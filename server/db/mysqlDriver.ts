// ============================================================
// Synchronous MySQL / MariaDB adapter for the repository layer.
//
// The repository and server routes are synchronous (`prepare().get/all/run`).
// mysql2 is async, so this driver owns one mysql2 connection in a worker
// thread and blocks the calling thread with Atomics.wait until the worker
// streams the JSON result back through a small shared buffer. That keeps the
// entire SQL layer unchanged between local SQLite and Hostinger MySQL.
// ============================================================
import { Worker } from 'node:worker_threads';
import type { SqlDatabase, SqlStatement } from './sqliteDriver';

export interface MysqlConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  socketPath?: string;
}

const SHARED_DATA_BYTES = 1024 * 1024;
const CONTROL_WORDS = 4;
const CONTROL_BYTES = CONTROL_WORDS * 4;
const QUERY_TIMEOUT_MS = Math.max(5000, Number(process.env.DB_QUERY_TIMEOUT_MS || 60000));

const MYSQL_WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
const mysql = require('mysql2/promise');
const { config, shared } = workerData;
const control = new Int32Array(shared, 0, ${CONTROL_WORDS});
const data = new Uint8Array(shared, ${CONTROL_BYTES}, ${SHARED_DATA_BYTES});
let connectionPromise = null;

function createConnection() {
  const options = {
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    charset: 'utf8mb4',
    dateStrings: true,
    decimalNumbers: true,
    supportBigNumbers: true,
    bigNumberStrings: false,
    multipleStatements: true,
    connectTimeout: 15000,
    timezone: 'Z',
    typeCast: (field, next) => {
      if (field && (field.type === 'DATETIME' || field.type === 'TIMESTAMP')) {
        const raw = next();
        if (raw === null || raw === undefined) return raw;
        if (typeof raw === 'string') {
          const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
          const parsed = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(normalized) ? normalized : normalized + 'Z');
          if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
        }
        return raw;
      }
      return next();
    }
  };
  if (config.socketPath) options.socketPath = config.socketPath;
  return mysql.createConnection(options);
}

async function getConnection() {
  if (!connectionPromise) {
    connectionPromise = createConnection().then(async (conn) => {
      try { await conn.query("SET time_zone = '+00:00'"); } catch (e) {}
      conn.on('error', () => {
        try { conn.destroy(); } catch (e) {}
        connectionPromise = null;
      });
      return conn;
    }).catch((err) => {
      connectionPromise = null;
      throw err;
    });
  }
  return connectionPromise;
}

function waitForAck() {
  while (Atomics.load(control, 0) !== 0) {
    Atomics.wait(control, 0, 1, 1000);
  }
}

function sendPayload(payload, isError) {
  const text = Buffer.from(JSON.stringify(payload === undefined ? null : payload, (key, value) => (
    typeof value === 'bigint' ? Number(value) : value
  )), 'utf8');
  let offset = 0;
  do {
    const remaining = text.length - offset;
    const chunkLength = Math.max(0, Math.min(${SHARED_DATA_BYTES}, remaining));
    if (chunkLength > 0) data.set(text.subarray(offset, offset + chunkLength), 0);
    offset += chunkLength;
    const done = offset >= text.length ? 1 : 0;
    Atomics.store(control, 1, chunkLength);
    Atomics.store(control, 2, done);
    Atomics.store(control, 3, isError ? 1 : 0);
    Atomics.store(control, 0, 1);
    Atomics.notify(control, 0);
    waitForAck();
  } while (offset < text.length);
}

parentPort.on('message', async (msg) => {
  try {
    const conn = await getConnection();
    const params = Array.isArray(msg.params) ? msg.params : [];
    if (msg.op === 'close') {
      try { await conn.end(); } catch (e) {}
      sendPayload({ success: true }, false);
      process.exit(0);
      return;
    }
    if (msg.op === 'exec') {
      const [result] = await conn.query(msg.sql, params);
      sendPayload({ changes: Number(result && result.affectedRows ? result.affectedRows : 0), lastInsertRowid: 0 }, false);
      return;
    }
    const [rows] = await conn.query(msg.sql, params);
    if (msg.op === 'run') {
      const header = Array.isArray(rows) ? rows[0] : rows;
      sendPayload({
        changes: Number(header && header.affectedRows ? header.affectedRows : 0),
        lastInsertRowid: Number(header && header.insertId ? header.insertId : 0)
      }, false);
      return;
    }
    if (msg.op === 'get') {
      sendPayload(Array.isArray(rows) ? (rows[0] === undefined ? null : rows[0]) : null, false);
      return;
    }
    sendPayload(Array.isArray(rows) ? rows : [], false);
  } catch (err) {
    const detail = {
      message: err && err.message ? err.message : String(err),
      code: err && err.code ? err.code : undefined,
      errno: err && err.errno ? err.errno : undefined,
      sqlState: err && err.sqlState ? err.sqlState : undefined
    };
    try { sendPayload(detail, true); } catch (e) {}
  }
});
`;

export function translateSqliteSqlForMysql(sql: string): string {
  let out = sql;
  out = out.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, 'INSERT IGNORE INTO');
  out = out.replace(/\bINSERT\s+OR\s+REPLACE\s+INTO\b/gi, 'REPLACE INTO');
  if (/\bON\s+CONFLICT\b[\s\S]*?\bDO\s+NOTHING\b/i.test(out)) {
    out = out.replace(/\bINSERT\s+INTO\b/i, 'INSERT IGNORE INTO');
    out = out.replace(/\s+ON\s+CONFLICT\s*(?:\([^)]*\))?\s+DO\s+NOTHING/gi, '');
  }
  out = out.replace(/\bON\s+CONFLICT\s*\([^)]*\)\s+DO\s+UPDATE\s+SET\b/gi, 'ON DUPLICATE KEY UPDATE');
  out = out.replace(/\bexcluded\.([A-Za-z_][A-Za-z0-9_]*)/gi, 'VALUES($1)');
  out = out.replace(/\bdatetime\(\s*'now'\s*\)/gi, 'UTC_TIMESTAMP()');
  out = out.replace(/\bdatetime\(\s*"now"\s*\)/gi, 'UTC_TIMESTAMP()');
  out = out.replace(/\bdatetime\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\)/gi, '$1');
  out = out.replace(/\browid\b/gi, 'id');
  if (/^\s*BEGIN\s*;?\s*$/i.test(out)) out = 'START TRANSACTION';
  return out;
}

function normalizeValue(value: any): any {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 19).replace('T', ' ');
    }
  }
  return value;
}

function normalizeSqlAndParams(rawSql: string, rawArgs: any[]): { sql: string; params: any[] } {
  let sql = translateSqliteSqlForMysql(rawSql);
  if (
    rawArgs.length === 1 &&
    rawArgs[0] &&
    typeof rawArgs[0] === 'object' &&
    !Array.isArray(rawArgs[0]) &&
    !Buffer.isBuffer(rawArgs[0]) &&
    !(rawArgs[0] instanceof Date)
  ) {
    const named = rawArgs[0] as Record<string, any>;
    const params: any[] = [];
    sql = sql.replace(/(^|[^@\w])@([A-Za-z_][A-Za-z0-9_]*)/g, (_match, prefix: string, name: string) => {
      params.push(normalizeValue(named[name]));
      return `${prefix}?`;
    });
    if (params.length > 0) return { sql, params };
  }
  const values = rawArgs.length === 1 && Array.isArray(rawArgs[0]) ? rawArgs[0] : rawArgs;
  return { sql, params: values.map(normalizeValue) };
}

function pragmaTableInfoStatement(tableName: string, db: MysqlDatabaseInternal): SqlStatement {
  const sql = `SELECT COLUMN_NAME AS name, DATA_TYPE AS type, IS_NULLABLE AS notnull, COLUMN_DEFAULT AS dflt_value, COLUMN_KEY AS pk
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
    ORDER BY ORDINAL_POSITION`;
  return db.createStatement(sql, [tableName]);
}

interface MysqlDatabaseInternal extends SqlDatabase {
  createStatement(sql: string, params: any[]): SqlStatement;
}

export function createMysqlDatabase(config: MysqlConfig): SqlDatabase {
  const shared = new SharedArrayBuffer(CONTROL_BYTES + SHARED_DATA_BYTES);
  const control = new Int32Array(shared, 0, CONTROL_WORDS);
  const data = new Uint8Array(shared, CONTROL_BYTES, SHARED_DATA_BYTES);
  const worker = new Worker(MYSQL_WORKER_SOURCE, { eval: true, workerData: { config, shared } });
  worker.unref();
  let closed = false;
  let nextRequestId = 1;

  const request = (payload: Record<string, any>): any => {
    if (closed) throw new Error('MySQL connection is closed');
    Atomics.store(control, 0, 0);
    Atomics.store(control, 1, 0);
    Atomics.store(control, 2, 0);
    Atomics.store(control, 3, 0);
    worker.postMessage({ id: nextRequestId++, ...payload });
    const chunks: Buffer[] = [];
    let isError = false;
    while (true) {
      const waitResult = Atomics.wait(control, 0, 0, QUERY_TIMEOUT_MS);
      if (waitResult === 'timed-out') {
        closed = true;
        try { void worker.terminate(); } catch { /* ignore */ }
        throw new Error(`MySQL query timed out after ${QUERY_TIMEOUT_MS}ms`);
      }
      const chunkLength = Atomics.load(control, 1);
      const done = Atomics.load(control, 2);
      if (Atomics.load(control, 3) === 1) isError = true;
      if (chunkLength > 0) chunks.push(Buffer.from(data.subarray(0, chunkLength)));
      Atomics.store(control, 0, 0);
      Atomics.notify(control, 0);
      if (done === 1) break;
    }
    const text = Buffer.concat(chunks).toString('utf8');
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      throw new Error('Invalid response received from the MySQL worker');
    }
    if (isError) {
      const err = new Error(parsed?.message || 'MySQL query failed') as Error & { code?: string; errno?: number; sqlState?: string };
      if (parsed?.code) err.code = parsed.code;
      if (parsed?.errno) err.errno = parsed.errno;
      if (parsed?.sqlState) err.sqlState = parsed.sqlState;
      throw err;
    }
    return parsed;
  };

  const db: MysqlDatabaseInternal = {
    createStatement(sql: string, params: any[]): SqlStatement {
      return {
        run: (...args: any[]) => {
          const normalized = normalizeSqlAndParams(sql, args);
          const result = request({
            op: 'run',
            sql: normalized.sql,
            params: params.length ? params : normalized.params
          });
          return {
            changes: Number(result?.changes ?? 0),
            lastInsertRowid: Number(result?.lastInsertRowid ?? 0)
          };
        },
        get: (...args: any[]) => {
          const normalized = normalizeSqlAndParams(sql, args);
          const result = request({
            op: 'get',
            sql: normalized.sql,
            params: params.length ? params : normalized.params
          });
          return result === null ? undefined : result;
        },
        all: (...args: any[]) => {
          const normalized = normalizeSqlAndParams(sql, args);
          const result = request({
            op: 'all',
            sql: normalized.sql,
            params: params.length ? params : normalized.params
          });
          return Array.isArray(result) ? result : [];
        }
      };
    },
    exec(sql: string): void {
      if (closed) throw new Error('MySQL connection is closed');
      const translated = translateSqliteSqlForMysql(sql);
      request({ op: 'exec', sql: translated, params: [] });
    },
    prepare(sql: string): SqlStatement {
      const pragma = sql.trim().match(/^PRAGMA\s+table_info\(\s*([A-Za-z0-9_]+)\s*\)$/i);
      if (pragma) return pragmaTableInfoStatement(pragma[1], db);
      return db.createStatement(sql, []);
    },
    transaction<T>(fn: (...args: any[]) => T): (...args: any[]) => T {
      return (...args: any[]): T => {
        request({ op: 'exec', sql: 'START TRANSACTION', params: [] });
        try {
          const result = fn(...args);
          request({ op: 'exec', sql: 'COMMIT', params: [] });
          return result;
        } catch (err) {
          try { request({ op: 'exec', sql: 'ROLLBACK', params: [] }); } catch { /* ignore */ }
          throw err;
        }
      };
    },
    close(): void {
      if (closed) return;
      try {
        request({ op: 'close', sql: '', params: [] });
      } catch {
        // ignore close errors
      }
      closed = true;
      try { void worker.terminate(); } catch { /* ignore */ }
    }
  };

  return db;
}

function safeDecodeUrlPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseMysqlUrl(rawUrl: string): MysqlConfig {
  const trimmed = String(rawUrl || '').trim();
  if (!/^(mysql|mysql2|mariadb):\/\//i.test(trimmed)) {
    throw new Error('DATABASE_URL must be a MySQL/MariaDB URL (mysql://user:password@host:3306/database).');
  }
  const normalized = trimmed.replace(/^(mysql2|mariadb):/i, 'mysql:');
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('DATABASE_URL is not a valid MySQL connection URL.');
  }
  const host = (parsed.hostname || '').replace(/^\[|\]$/g, '').trim();
  const database = safeDecodeUrlPart(parsed.pathname.replace(/^\/+/, '')).trim();
  const user = safeDecodeUrlPart(parsed.username || '').trim();
  const password = safeDecodeUrlPart(parsed.password || '');
  const port = Number(parsed.port || 3306) || 3306;
  const socketPath = String(parsed.searchParams.get('socket') || parsed.searchParams.get('socketPath') || '').trim() || undefined;
  if (!host) throw new Error('DATABASE_URL is missing the MySQL host.');
  if (!database) throw new Error('DATABASE_URL is missing the MySQL database name.');
  if (!user) throw new Error('DATABASE_URL is missing the MySQL username.');
  return { host, port, database, user, password, socketPath };
}

export function resolveMysqlConfigFromEnv(env: NodeJS.ProcessEnv = process.env): MysqlConfig {
  const databaseUrl = String(env.DATABASE_URL || env.MYSQL_URL || env.DB_URL || '').trim();
  if (databaseUrl) {
    const parsed = parseMysqlUrl(databaseUrl);
    const socketOverride = String(env.DB_SOCKET || env.MYSQL_SOCKET || '').trim();
    if (socketOverride) parsed.socketPath = socketOverride;
    return parsed;
  }
  const host = String(env.DB_HOST || env.MYSQL_HOST || '127.0.0.1').trim();
  const database = String(env.DB_NAME || env.DB_DATABASE || env.MYSQL_DATABASE || '').trim();
  const user = String(env.DB_USER || env.DB_USERNAME || env.MYSQL_USER || '').trim();
  const password = String(env.DB_PASSWORD ?? env.DB_PASS ?? env.MYSQL_PASSWORD ?? '');
  const port = Number(env.DB_PORT || env.MYSQL_PORT || 3306) || 3306;
  const socketPath = String(env.DB_SOCKET || env.MYSQL_SOCKET || '').trim() || undefined;
  if (!database) {
    throw new Error('MySQL database name is missing. Set DATABASE_URL or DB_NAME (or DB_DATABASE) in the environment.');
  }
  if (!user) {
    throw new Error('MySQL username is missing. Set DATABASE_URL or DB_USER (or DB_USERNAME) in the environment.');
  }
  return {
    host,
    port,
    database,
    user,
    password,
    socketPath: socketPath || (host.startsWith('/') ? host : undefined)
  };
}
