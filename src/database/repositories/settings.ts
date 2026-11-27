import { nowISO } from '@/domain/ids';
import type { Driver } from '@/types/models';
import type { Db } from '../db';
import { opt } from '../rows';

export async function getDriver(db: Db): Promise<Driver | null> {
  const r = await db.get<{ name: string; photo_uri: string | null; onboarding_done: number }>(
    'SELECT name, photo_uri, onboarding_done FROM driver_settings WHERE id = 1',
  );
  return r ? { name: r.name, photoUri: r.photo_uri, onboardingDone: r.onboarding_done === 1 } : null;
}

export async function saveDriver(db: Db, d: { name: string; photoUri?: string | null; onboardingDone?: boolean }): Promise<void> {
  const name = opt(d.name);
  if (!name) throw new Error('Informe o nome do motorista');
  const now = nowISO();
  await db.run(
    `INSERT INTO driver_settings (id, name, photo_uri, onboarding_done, created_at, updated_at)
     VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name,
       photo_uri = COALESCE(excluded.photo_uri, driver_settings.photo_uri),
       onboarding_done = MAX(driver_settings.onboarding_done, excluded.onboarding_done),
       updated_at = excluded.updated_at`,
    [name, d.photoUri ?? null, d.onboardingDone ? 1 : 0, now, now],
  );
}

export async function setDriverPhoto(db: Db, uri: string | null): Promise<void> {
  await db.run('UPDATE driver_settings SET photo_uri = ?, updated_at = ? WHERE id = 1', [uri, nowISO()]);
}

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const r = await db.get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]);
  return r?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.run('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
}

export interface AppPreferences {
  notifyTrips: boolean;
  tripReminderMinutes: number;
  notifyDeliveries: boolean;
  notifyMaintenance: boolean;
  notifyBackupDays: number;
  voiceFeedback: boolean;
  haptics: boolean;
  autoLockMinutes: number;
  theme: 'sistema' | 'claro' | 'escuro';
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  notifyTrips: true,
  tripReminderMinutes: 30,
  notifyDeliveries: true,
  notifyMaintenance: true,
  notifyBackupDays: 7,
  voiceFeedback: false,
  haptics: true,
  autoLockMinutes: 5,
  theme: 'sistema',
};

export async function getPreferences(db: Db): Promise<AppPreferences> {
  const raw = await getSetting(db, 'preferences');
  if (!raw) return DEFAULT_PREFERENCES;
  try {
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<AppPreferences>) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(db: Db, prefs: Partial<AppPreferences>): Promise<AppPreferences> {
  const next = { ...(await getPreferences(db)), ...prefs };
  await setSetting(db, 'preferences', JSON.stringify(next));
  return next;
}
