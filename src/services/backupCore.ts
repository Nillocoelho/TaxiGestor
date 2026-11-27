import { gcm } from '@noble/ciphers/aes.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { z } from 'zod';
import type { Db, SqlParam } from '@/database/db';
import { LATEST_SCHEMA_VERSION } from '@/database/migrations';
import { bytesToBase64, base64ToBytes, utf8Decode, utf8Encode } from '@/utils/encoding';

/**
 * Backup format (platform independent, so it can be unit tested):
 * a JSON snapshot of every table plus the private photos, encrypted with
 * AES-256-GCM using a key derived from the driver's password (PBKDF2-SHA256).
 * Only audited libraries are used (@noble/ciphers, @noble/hashes); no custom crypto.
 */

/** Insert order respects foreign keys; deletes run in reverse. */
export const BACKUP_TABLES = [
  'app_settings',
  'driver_settings',
  'vehicles',
  'vehicle_replacements',
  'customers',
  'customer_addresses',
  'trips',
  'trip_seats',
  'reservations',
  'deliveries',
  'trip_stops',
  'financial_transactions',
  'payments',
  'fuel_records',
  'energy_charge_records',
  'mileage_records',
  'gps_sessions',
  'gps_points',
  'maintenance_records',
  'reminders',
  'backup_history',
] as const;

const SnapshotSchema = z.object({
  format: z.literal('taxigestor-dados'),
  schemaVersion: z.number().int().positive(),
  createdAt: z.string(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])))),
  /** Relative path inside the app's private folder -> base64 content. */
  files: z.record(z.string(), z.string()),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

const EnvelopeSchema = z.object({
  format: z.literal('taxigestor-backup'),
  version: z.literal(1),
  kdf: z.object({ alg: z.literal('pbkdf2-sha256'), iterations: z.number().int().min(10_000), salt: z.string() }),
  cipher: z.literal('aes-256-gcm'),
  nonce: z.string(),
  data: z.string(),
});

export const KDF_ITERATIONS = 100_000;
export const MIN_PASSWORD_LENGTH = 6;

export async function buildSnapshot(db: Db, readFile: (relPath: string) => Promise<string | null>): Promise<Snapshot> {
  const tables: Snapshot['tables'] = {};
  for (const t of BACKUP_TABLES) tables[t] = await db.all<Record<string, string | number | null>>(`SELECT * FROM ${t}`);
  const files: Snapshot['files'] = {};
  for (const rel of photoPaths(tables)) {
    const b64 = await readFile(rel);
    if (b64) files[rel] = b64;
  }
  return { format: 'taxigestor-dados', schemaVersion: LATEST_SCHEMA_VERSION, createdAt: new Date().toISOString(), tables, files };
}

/** Photos are stored as paths relative to the private documents folder. */
function photoPaths(tables: Snapshot['tables']): string[] {
  const out = new Set<string>();
  for (const [table, col] of [
    ['vehicles', 'photo_uri'],
    ['deliveries', 'photo_uri'],
    ['driver_settings', 'photo_uri'],
  ] as const) {
    for (const row of tables[table] ?? []) {
      const v = row[col];
      if (typeof v === 'string' && v && !v.includes('://')) out.add(v);
    }
  }
  return [...out];
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number) {
  return pbkdf2Async(sha256, utf8Encode(password), salt, { c: iterations, dkLen: 32 });
}

export async function encryptSnapshot(snapshot: Snapshot, password: string, randomBytes: (n: number) => Uint8Array): Promise<string> {
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`A senha do backup precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres`);
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  const data = gcm(key, nonce).encrypt(utf8Encode(JSON.stringify(snapshot)));
  return JSON.stringify({
    format: 'taxigestor-backup',
    version: 1,
    kdf: { alg: 'pbkdf2-sha256', iterations: KDF_ITERATIONS, salt: bytesToBase64(salt) },
    cipher: 'aes-256-gcm',
    nonce: bytesToBase64(nonce),
    data: bytesToBase64(data),
  });
}

export class BackupError extends Error {}

/** Decrypts and validates a backup file. Never touches the database. */
export async function decryptBackup(fileText: string, password: string): Promise<Snapshot> {
  let envelope: z.infer<typeof EnvelopeSchema>;
  try {
    envelope = EnvelopeSchema.parse(JSON.parse(fileText));
  } catch {
    throw new BackupError('Este arquivo não é um backup do TaxiGestor');
  }
  const key = await deriveKey(password, base64ToBytes(envelope.kdf.salt), envelope.kdf.iterations);
  let plain: Uint8Array;
  try {
    plain = gcm(key, base64ToBytes(envelope.nonce)).decrypt(base64ToBytes(envelope.data));
  } catch {
    throw new BackupError('Senha incorreta ou arquivo corrompido');
  }
  const parsed = SnapshotSchema.safeParse(JSON.parse(utf8Decode(plain)));
  if (!parsed.success) throw new BackupError('O conteúdo do backup está incompleto');
  if (parsed.data.schemaVersion > LATEST_SCHEMA_VERSION) {
    throw new BackupError('Este backup foi feito por uma versão mais nova do app. Atualize o TaxiGestor antes de restaurar.');
  }
  return parsed.data;
}

export function summarizeSnapshot(s: Snapshot) {
  const n = (t: string) => s.tables[t]?.length ?? 0;
  return {
    createdAt: s.createdAt,
    vehicles: n('vehicles'),
    customers: n('customers'),
    trips: n('trips'),
    deliveries: n('deliveries'),
    entries: n('financial_transactions'),
    photos: Object.keys(s.files).length,
  };
}

/**
 * Replaces all data with the snapshot inside one transaction: if anything fails,
 * the current data stays exactly as it was. Files are written before the data swap.
 */
export async function restoreSnapshot(db: Db, s: Snapshot, writeFile: (relPath: string, base64: string) => Promise<void>): Promise<void> {
  for (const [rel, b64] of Object.entries(s.files)) {
    if (rel.includes('..') || rel.startsWith('/')) throw new BackupError('Caminho de arquivo inválido no backup');
    await writeFile(rel, b64);
  }
  await db.transaction(async () => {
    for (const t of [...BACKUP_TABLES].reverse()) await db.run(`DELETE FROM ${t}`);
    for (const t of BACKUP_TABLES) {
      const rows = s.tables[t] ?? [];
      for (const row of rows) {
        const cols = Object.keys(row);
        if (cols.some((c) => !/^[a-z_]+$/.test(c))) throw new BackupError('Coluna inválida no backup');
        await db.run(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => row[c] as SqlParam));
      }
    }
    const fk = await db.all('PRAGMA foreign_key_check');
    if (fk.length) throw new BackupError('O backup tem referências quebradas e não foi restaurado');
  });
}
