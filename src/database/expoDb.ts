import type { SQLiteDatabase } from 'expo-sqlite';
import type { Db, SqlParam } from './db';
import { createTransactionRunner } from './transaction';

export const DATABASE_NAME = 'taxigestor.db';

/** Wraps expo-sqlite in the Db contract used by repositories. */
export function createExpoDb(sqlite: SQLiteDatabase): Db {
  const exec = (sql: string) => sqlite.execAsync(sql);
  return {
    exec,
    async run(sql, params: SqlParam[] = []) {
      const r = await sqlite.runAsync(sql, params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    get: <T,>(sql: string, params: SqlParam[] = []) => sqlite.getFirstAsync<T>(sql, params),
    all: <T,>(sql: string, params: SqlParam[] = []) => sqlite.getAllAsync<T>(sql, params),
    transaction: createTransactionRunner(exec),
  };
}
