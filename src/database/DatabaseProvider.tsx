import type { ReactNode } from 'react';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { createExpoDb, DATABASE_NAME } from './expoDb';
import { migrate } from './migrations';
import { unlockConnection } from './openDatabase';

async function initDatabase(sqlite: SQLiteDatabase) {
  // The key must be the first statement on the connection.
  await unlockConnection(sqlite);
  await sqlite.execAsync('PRAGMA journal_mode = WAL;');
  await migrate(createExpoDb(sqlite));
}

/**
 * Opens the encrypted database and runs migrations before rendering the app.
 * Do NOT add `useSuspense`: SQLiteProvider throws on render when it gets both `onError`
 * and `useSuspense`, which closed the app on start in v0.2.0 (see tests/screens/startup.test.tsx).
 * Without suspense it renders nothing until the database is open; the native splash stays up.
 */
export function DatabaseProvider({ children, onError }: { children: ReactNode; onError: (e: Error) => void }) {
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase} onError={onError}>
      {children}
    </SQLiteProvider>
  );
}
