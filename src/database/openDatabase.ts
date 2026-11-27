import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { DATABASE_NAME } from './expoDb';
import { attachEncryptedSql, keyPragma, planEncryption } from './encryption';

/**
 * Whole-database encryption with SQLCipher. The 256-bit key is random, created on first
 * start and kept only in the Android Keystore (expo-secure-store). It never leaves the phone
 * and is not in backups: backups have their own password.
 */
const KEY_NAME = 'tg.dbkey.v1';

let cachedKey: string | null = null;

export async function getDatabaseKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  let key = await SecureStore.getItemAsync(KEY_NAME);
  if (!key) {
    key = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(KEY_NAME, key);
  }
  cachedKey = key;
  return key;
}

export interface DatabaseStatus {
  encrypted: boolean;
  migrated: boolean;
}

async function cipherAvailable(db: SQLite.SQLiteDatabase): Promise<boolean> {
  try {
    return (await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version')) != null;
  } catch {
    return false;
  }
}

function removeIfExists(path: string) {
  try {
    const f = new File(path.startsWith('file:') ? path : `file://${path}`);
    if (f.exists) f.delete();
  } catch {
    // nothing to clean
  }
}

/**
 * Runs before the app opens the database: checks SQLCipher support and, if an older plain
 * database exists, converts it to an encrypted one. The original file is only replaced after
 * the encrypted copy is complete, so an interruption never loses data.
 */
let status: DatabaseStatus = { encrypted: false, migrated: false };

/** Result of the last prepareDatabase(), for the settings screen. */
export const databaseStatus = () => status;

export async function prepareDatabase(): Promise<DatabaseStatus> {
  status = await prepare();
  return status;
}

async function prepare(): Promise<DatabaseStatus> {
  const probe = await SQLite.openDatabaseAsync(DATABASE_NAME, { useNewConnection: true });
  const path = probe.databasePath;
  const encPath = `${path}.cifrado`;
  try {
    const hasCipher = await cipherAvailable(probe);
    let plainReadable = false;
    let tableCount = 0;
    if (hasCipher) {
      try {
        tableCount = (await probe.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM sqlite_master'))?.n ?? 0;
        plainReadable = true;
      } catch {
        plainReadable = false; // already encrypted
      }
    }
    const plan = planEncryption({ cipherAvailable: hasCipher, plainReadable, tableCount });
    if (plan === 'sem_suporte') return { encrypted: false, migrated: false };
    if (plan === 'abrir') return { encrypted: true, migrated: false };

    removeIfExists(encPath);
    const key = await getDatabaseKey();
    await probe.execAsync('PRAGMA wal_checkpoint(TRUNCATE);');
    await probe.execAsync(attachEncryptedSql(encPath, key));
    await probe.execAsync("SELECT sqlcipher_export('cifrado');");
    const version = (await probe.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
    await probe.execAsync(`PRAGMA cifrado.user_version = ${Number(version)};`);
    await probe.execAsync('DETACH DATABASE cifrado;');
    await probe.closeAsync();
    for (const suffix of ['', '-wal', '-shm']) removeIfExists(`${path}${suffix}`);
    new File(encPath.startsWith('file:') ? encPath : `file://${encPath}`).move(new File(path.startsWith('file:') ? path : `file://${path}`));
    return { encrypted: true, migrated: true };
  } finally {
    await probe.closeAsync().catch(() => undefined);
  }
}

/** Must be the first statement on every connection (app and background GPS task). */
export async function unlockConnection(db: SQLite.SQLiteDatabase): Promise<boolean> {
  if (!(await cipherAvailable(db))) return false;
  await db.execAsync(keyPragma(await getDatabaseKey()));
  // Fails with "file is not a database" if the key does not match.
  await db.getFirstAsync('SELECT count(*) FROM sqlite_master');
  return true;
}
