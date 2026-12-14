// ============================================================
// Driver-agnostic synchronous SQLite wrapper.
//
// Uses Node's built-in `node:sqlite` (Node >= 22.5). This avoids a
// native build step, which fails on machines without a C++ toolchain
// (better-sqlite3 cannot provide prebuilt binaries for Node 24 yet).
//
// The wrapper exposes `exec / prepare / transaction`, so the repository
// code is identical regardless of the underlying driver. Phase 2 swaps
// this whole file for the MySQL adapter behind the same interface.
// ============================================================

export interface SqlStatement {
  run(...params: any[]): { changes: number; lastInsertRowid: number | bigint };
  get(...params: any[]): any;
  all(...params: any[]): any[];
}

export interface SqlDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
  transaction<T>(fn: (...args: any[]) => T): (...args: any[]) => T;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (path: string, options?: any) => {
    exec(sql: string): void;
    prepare(sql: string): SqlStatement;
    close(): void;
  };
}

function loadNodeSqlite(): NodeSqliteModule | null {
  try {
    const mod = (process as any).getBuiltinModule?.('node:sqlite');
    if (mod?.DatabaseSync) return mod as NodeSqliteModule;
  } catch {
    // node:sqlite not available on this Node version
  }
  return null;
}

export function createSqliteDatabase(file: string): SqlDatabase {
  const nodeSqlite = loadNodeSqlite();
  if (!nodeSqlite) {
    throw new Error(
      'SQLite engine unavailable. `node:sqlite` requires Node >= 22.5. ' +
      'On older Node, install better-sqlite3 or set DB_CLIENT=mysql.'
    );
  }

  const db = new nodeSqlite.DatabaseSync(file);
  // Journal mode DELETE keeps everything inside the single .sqlite file so it
  // can be inspected directly by SQLite viewer tools (no -wal/-shm siblings).
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec('PRAGMA foreign_keys = ON;');

  return {
    exec: (sql: string) => db.exec(sql),
    prepare: (sql: string) => db.prepare(sql),
    transaction: <T>(fn: (...args: any[]) => T) => (...args: any[]): T => {
      db.exec('BEGIN');
      try {
        const result = fn(...args);
        db.exec('COMMIT');
        return result;
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch { /* ignore rollback failure */ }
        throw err;
      }
    },
    close: () => db.close()
  };
}
