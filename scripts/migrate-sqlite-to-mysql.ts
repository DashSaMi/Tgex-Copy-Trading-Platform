// ============================================================
// Copy local SQLite data (data/tgex.sqlite) into MySQL/MariaDB.
//
// Usage:
//   npx tsx scripts/migrate-sqlite-to-mysql.ts
//     -> writes deploy/tgex-sqlite-data.mysql.sql for phpMyAdmin import
//   npx tsx scripts/migrate-sqlite-to-mysql.ts --apply
//     -> connects using DATABASE_URL (or DB_* env vars) and applies schema + data
//   Options: --sqlite <path> --out <path>
//
// The local SQLite file is opened READ-ONLY and never modified.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { resolveMysqlConfigFromEnv } from '../server/db/mysqlDriver';

dotenv.config();

const args = process.argv.slice(2);
const hasFlag = (flag: string) => args.includes(flag);
const optionValue = (flag: string): string | undefined => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : undefined;
};

const sqliteFile = optionValue('--sqlite') || process.env.SQLITE_FILE || process.env.DB_FILE || path.join(process.cwd(), 'data', 'tgex.sqlite');
const outFile = optionValue('--out') || path.join(process.cwd(), 'deploy', 'tgex-sqlite-data.mysql.sql');
const schemaFile = path.join(process.cwd(), 'server', 'db', 'schema.mysql.sql');
const apply = hasFlag('--apply');

if (!fs.existsSync(sqliteFile)) {
  console.error(`SQLite file not found: ${sqliteFile}`);
  process.exit(1);
}
if (!fs.existsSync(schemaFile)) {
  console.error(`MySQL schema not found: ${schemaFile}`);
  process.exit(1);
}

interface TableSchema {
  columns: Map<string, { datetime: boolean }>;
}

function parseMysqlSchema(schemaSql: string): { tableOrder: string[]; tables: Map<string, TableSchema> } {
  const tableOrder: string[] = [];
  const tables = new Map<string, TableSchema>();
  const tableRegex = /CREATE TABLE IF NOT EXISTS\s+`?([A-Za-z0-9_]+)`?\s*\(([\s\S]*?)\n\)\s*ENGINE/gi;
  let match: RegExpExecArray | null;
  while ((match = tableRegex.exec(schemaSql))) {
    const tableName = match[1];
    const body = match[2];
    const columns = new Map<string, { datetime: boolean }>();
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('--')) continue;
      if (/^(PRIMARY\s+KEY|UNIQUE\s+KEY|KEY|INDEX|CONSTRAINT)\b/i.test(line)) continue;
      const colMatch = line.match(/^`?([A-Za-z0-9_]+)`?\s+([A-Za-z]+)/);
      if (!colMatch) continue;
      columns.set(colMatch[1], { datetime: /^(DATETIME|TIMESTAMP)$/i.test(colMatch[2]) });
    }
    tableOrder.push(tableName);
    tables.set(tableName, { columns });
  }
  return { tableOrder, tables };
}

function sqlLiteral(value: any): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (Buffer.isBuffer(value)) return `X'${value.toString('hex')}'`;
  const str = String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\x1a/g, '\\Z');
  return `'${str}'`;
}

function convertValue(value: any, datetime: boolean): any {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    if (datetime) {
      const trimmed = value.trim();
      if (!trimmed || /^0000-00-00/.test(trimmed)) return null;
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(trimmed)) {
        const parsed = new Date(trimmed);
        if (!Number.isNaN(parsed.getTime())) {
          return parsed.toISOString().slice(0, 19).replace('T', ' ');
        }
      }
    }
  }
  return value;
}

function buildBatches(
  tableName: string,
  columns: string[],
  rows: any[][],
  batchSize = 100
): string[] {
  const statements: string[] = [];
  const colList = columns.map(c => `\`${c}\``).join(', ');
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const valuesSql = batch
      .map(row => `(${row.map(sqlLiteral).join(', ')})`)
      .join(',\n');
    statements.push(`REPLACE INTO \`${tableName}\` (${colList}) VALUES\n${valuesSql};`);
  }
  return statements;
}

async function main() {
  const schemaSql = fs.readFileSync(schemaFile, 'utf8');
  const { tableOrder, tables } = parseMysqlSchema(schemaSql);
  const sqlite = new DatabaseSync(sqliteFile, { readOnly: true });
  const sqliteTables = new Set(
    (sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>)
      .map(r => r.name)
  );

  const tableBatches: Array<{ table: string; rows: number; statements: string[] }> = [];
  for (const tableName of tableOrder) {
    if (!sqliteTables.has(tableName)) continue;
    const mysqlTable = tables.get(tableName);
    if (!mysqlTable) continue;
    const sqliteCols = (sqlite.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>).map(r => r.name);
    const columns = sqliteCols.filter(c => mysqlTable.columns.has(c));
    if (columns.length === 0) continue;
    const rawRows = sqlite.prepare(`SELECT ${columns.map(c => `\`${c}\``).join(', ')} FROM \`${tableName}\``).all() as Array<Record<string, any>>;
    const rows = rawRows.map(row =>
      columns.map(col => convertValue(row[col], mysqlTable.columns.get(col)?.datetime === true))
    );
    if (rows.length === 0) continue;
    tableBatches.push({ table: tableName, rows: rows.length, statements: buildBatches(tableName, columns, rows) });
  }
  sqlite.close();

  const totalRows = tableBatches.reduce((sum, t) => sum + t.rows, 0);
  console.log(`Read ${totalRows} rows from ${tableBatches.length} SQLite tables (read-only): ${path.relative(process.cwd(), sqliteFile)}`);

  if (apply) {
    const config = resolveMysqlConfigFromEnv(process.env);
    const conn = await mysql.createConnection({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      socketPath: config.socketPath,
      charset: 'utf8mb4',
      multipleStatements: true
    });
    try {
      console.log(`Applying schema + data to MySQL ${config.host}:${config.port}/${config.database} ...`);
      await conn.query(schemaSql);
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const table of tableBatches) {
        for (const statement of table.statements) {
          await conn.query(statement);
        }
        console.log(`  copied ${table.table}: ${table.rows} rows`);
      }
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      console.log(`Done. Applied ${totalRows} rows to MySQL.`);
    } finally {
      await conn.end();
    }
    return;
  }

  const dump = [
    '-- Tgex SQLite -> MySQL/MariaDB data import',
    `-- Generated from ${path.basename(sqliteFile)} (${totalRows} rows)`,
    '-- Import this file in phpMyAdmin after selecting the Hostinger database.',
    '',
    schemaSql.trim(),
    '',
    'SET FOREIGN_KEY_CHECKS = 0;',
    '',
    ...tableBatches.flatMap(table => [
      `-- ${table.table} (${table.rows} rows)`,
      ...table.statements,
      ''
    ]),
    'SET FOREIGN_KEY_CHECKS = 1;',
    ''
  ].join('\n');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, dump, 'utf8');
  for (const table of tableBatches) {
    console.log(`  prepared ${table.table}: ${table.rows} rows`);
  }
  console.log(`Wrote MySQL import file: ${outFile}`);
}

main().catch(err => {
  console.error('Migration failed:', err?.message || err);
  process.exit(1);
});
