import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SQLite from 'expo-sqlite';
import type { Db } from '@/database/db';
import { createExpoDb, DATABASE_NAME } from '@/database/expoDb';
import { unlockConnection } from '@/database/openDatabase';
import { appendFixes, endSession, openSession, pauseSession, resumeSession, startSession } from '@/database/repositories/gps';

/**
 * GPS mileage. Location is collected only while a session the driver started is open.
 * Android may stop the background service; the app detects that and lets the driver correct it.
 */
export const GPS_TASK = 'taxigestor-gps';

// Must be defined at module scope; this file is imported at the top of the root layout.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(GPS_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  try {
    const sqlite = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await unlockConnection(sqlite);
    const db = createExpoDb(sqlite);
    await db.exec('PRAGMA foreign_keys = ON;');
    const s = await openSession(db);
    if (!s || s.status !== 'ativa') return;
    await appendFixes(
      db,
      s.id,
      data.locations.map((l) => ({ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy ?? null, ts: l.timestamp })),
    );
  } catch {
    // Never crash the background task; the screen shows the session state.
  }
});

export type GpsPermission = 'ok' | 'sem_permissao' | 'sem_segundo_plano';

export async function requestGpsPermission(): Promise<GpsPermission> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return 'sem_permissao';
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.granted ? 'ok' : 'sem_segundo_plano';
}

async function startUpdates() {
  if (await Location.hasStartedLocationUpdatesAsync(GPS_TASK).catch(() => false)) return;
  await Location.startLocationUpdatesAsync(GPS_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 5000,
    distanceInterval: 15,
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: 'TaxiGestor registrando quilometragem',
      notificationBody: 'Toque para abrir. Encerre no app quando terminar.',
      notificationColor: '#17804A',
      killServiceOnDestroy: false,
    },
  });
}

async function stopUpdates() {
  if (await Location.hasStartedLocationUpdatesAsync(GPS_TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(GPS_TASK);
}

export async function startGps(db: Db, vehicleId: string, tripId: string | null): Promise<GpsPermission> {
  const perm = await requestGpsPermission();
  if (perm === 'sem_permissao') return perm;
  const id = await startSession(db, vehicleId, tripId);
  try {
    await startUpdates();
  } catch (e) {
    await endSession(db, id, 'interrompida');
    throw e;
  }
  return perm;
}

export async function pauseGps(db: Db): Promise<void> {
  const s = await openSession(db);
  if (s) await pauseSession(db, s.id);
  await stopUpdates();
}

export async function resumeGps(db: Db): Promise<void> {
  const s = await openSession(db);
  if (!s) return;
  await resumeSession(db, s.id);
  await startUpdates();
}

/** Ends the open session (if any) and returns the estimated km. */
export async function stopGps(db: Db): Promise<number | null> {
  await stopUpdates();
  const s = await openSession(db);
  if (!s) return null;
  return endSession(db, s.id);
}

/** True when a session is marked active but Android is no longer delivering locations. */
export async function gpsWasInterrupted(db: Db): Promise<boolean> {
  const s = await openSession(db);
  if (!s || s.status !== 'ativa') return false;
  const running = await Location.hasStartedLocationUpdatesAsync(GPS_TASK).catch(() => false);
  return !running;
}

/**
 * Quick position for tagging a boarding point. Uses the last known fix when it is recent,
 * otherwise asks for a fresh one with a short timeout. Never blocks the action on failure.
 */
export async function currentPoint(timeoutMs = 6000): Promise<{ lat: number; lng: number } | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) return null;
      if (!(await Location.requestForegroundPermissionsAsync()).granted) return null;
    }
    const last = await Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000, requiredAccuracy: 60 });
    const fix =
      last ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<null>((r) => setTimeout(() => r(null), timeoutMs)),
      ]));
    return fix ? { lat: fix.coords.latitude, lng: fix.coords.longitude } : null;
  } catch {
    return null;
  }
}
