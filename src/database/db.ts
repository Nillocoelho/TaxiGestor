/**
 * Minimal database contract used by repositories and services. The app implements it
 * with expo-sqlite; tests implement it with better-sqlite3, so the same SQL runs in both.
 */
export type SqlParam = string | number | null;

export interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<RunResult>;
  get<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  /** Runs `fn` atomically; any thrown error rolls everything back. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

/** Domain error with a message that can be shown to the driver as-is. */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}
