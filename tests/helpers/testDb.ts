import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import type { Db, SqlParam } from '@/database/db';
import { migrate } from '@/database/migrations';
import { createTransactionRunner } from '@/database/transaction';
import { setIdGenerator } from '@/domain/ids';
import { createFirstVehicle } from '@/database/repositories/vehicles';
import { SUGGESTED_VEHICLE, type VehicleDraft } from '@/domain/vehicles';

setIdGenerator(randomUUID);

/** Real SQLite (in memory) behind the same Db contract the app uses. */
export function createTestDb(): Db & { raw: Database.Database } {
  const raw = new Database(':memory:');
  const exec = async (sql: string) => {
    raw.exec(sql);
  };
  return {
    raw,
    exec,
    async run(sql: string, params: SqlParam[] = []) {
      const r = raw.prepare(sql).run(...params);
      return { changes: r.changes, lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async get<T>(sql: string, params: SqlParam[] = []) {
      return (raw.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async all<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params) as T[];
    },
    transaction: createTransactionRunner(exec),
  };
}

export async function migratedDb() {
  const db = createTestDb();
  await migrate(db);
  return db;
}

export const corolla = (over: Partial<VehicleDraft> = {}): VehicleDraft => ({
  ...SUGGESTED_VEHICLE,
  version: null,
  year: 2024,
  colorName: 'Prata',
  colorHex: '#B8BEC3',
  plate: 'BRA2E19',
  nickname: null,
  tankLiters: 43,
  initialKm: 10000,
  startedAt: '2025-01-10',
  ...over,
});

export async function dbWithCar() {
  const db = await migratedDb();
  const vehicleId = await createFirstVehicle(db, corolla());
  return { db, vehicleId };
}
