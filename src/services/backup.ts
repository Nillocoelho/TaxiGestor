import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as Crypto from 'expo-crypto';
import type { Db } from '@/database/db';
import { LATEST_SCHEMA_VERSION } from '@/database/migrations';
import { newId, nowISO } from '@/domain/ids';
import { todayISO } from '@/domain/dates';
import { buildSnapshot, decryptBackup, encryptSnapshot, restoreSnapshot, summarizeSnapshot, type Snapshot } from './backupCore';
import { readPhotoBase64, writePhotoBase64 } from './files';
import { getDatabaseKey } from '@/database/openDatabase';

/** File-system side of backups: create, share, pick, and keep a safety copy before restoring. */

const SAFETY_DIR = 'seguranca';

export async function exportBackup(db: Db, password: string): Promise<{ fileName: string }> {
  const snap = await buildSnapshot(db, readPhotoBase64);
  const text = await encryptSnapshot(snap, password, (n) => Crypto.getRandomBytes(n));
  const fileName = `taxigestor-${todayISO()}-${Date.now().toString().slice(-5)}.tgbackup`;
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await db.run(`INSERT INTO backup_history (id, created_at, kind, file_name, schema_version) VALUES (?, ?, 'exportado', ?, ?)`, [
    newId(), nowISO(), fileName, LATEST_SCHEMA_VERSION,
  ]);
  if (!(await Sharing.isAvailableAsync())) throw new Error('O compartilhamento não está disponível neste celular');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/octet-stream', dialogTitle: 'Salvar backup do TaxiGestor' });
  return { fileName };
}

export async function pickBackupFile(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  return new File(r.assets[0].uri).text();
}

export async function openBackup(text: string, password: string) {
  const snap = await decryptBackup(text, password);
  return { snap, summary: summarizeSnapshot(snap) };
}

/**
 * Restores a validated snapshot. An encrypted copy of the current data (same key as the
 * database) is kept in the app's private folder first, so the previous state can be recovered.
 */
export async function restoreBackup(db: Db, snap: Snapshot): Promise<void> {
  const current = await buildSnapshot(db, readPhotoBase64);
  const dir = new Directory(Paths.document, SAFETY_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const safety = new File(dir, `antes-de-restaurar-${Date.now()}.tgbackup`);
  safety.create();
  safety.write(await encryptSnapshot(current, await getDatabaseKey(), (n) => Crypto.getRandomBytes(n)));
  await restoreSnapshot(db, snap, writePhotoBase64);
  await db.run(`INSERT INTO backup_history (id, created_at, kind, file_name, schema_version) VALUES (?, ?, 'restaurado', ?, ?)`, [
    newId(), nowISO(), safety.name, snap.schemaVersion,
  ]);
}

export async function lastBackupDate(db: Db): Promise<string | null> {
  const r = await db.get<{ d: string | null }>("SELECT MAX(created_at) AS d FROM backup_history WHERE kind = 'exportado'");
  return r?.d ?? null;
}

export async function shareTextFile(name: string, content: string, mimeType: string) {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}
