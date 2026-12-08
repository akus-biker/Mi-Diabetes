/**
 * Adaptador mínimo para correr los repositorios en los tests con el SQLite de Node,
 * imitando la API de expo-sqlite que usamos. Solo para tests.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite');

type Param = string | number | null;
const norm = (params: unknown[]): Param[] =>
  (params.length === 1 && Array.isArray(params[0]) ? params[0] : params) as Param[];

export function openTestDb() {
  const raw = new DatabaseSync(':memory:');
  const db = {
    async execAsync(sql: string) {
      if (/^\s*PRAGMA key/i.test(sql)) return; // sin SQLCipher en Node
      raw.exec(sql);
    },
    async runAsync(sql: string, ...params: unknown[]) {
      const r = raw.prepare(sql).run(...norm(params));
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null> {
      return (raw.prepare(sql).get(...norm(params)) as T) ?? null;
    },
    async getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]> {
      return raw.prepare(sql).all(...norm(params)) as T[];
    },
    async withTransactionAsync(fn: () => Promise<void>) {
      raw.exec('BEGIN');
      try {
        await fn();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db as unknown as import('expo-sqlite').SQLiteDatabase;
}
