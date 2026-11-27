import { newId, nowISO } from '@/domain/ids';
import { addFix, metersToKm, type GpsFix, type TrackState } from '@/domain/gps';
import { todayISO } from '@/domain/dates';
import type { GpsSession } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelize } from '../rows';

export async function openSession(db: Db): Promise<GpsSession | null> {
  const r = await db.get<Record<string, unknown>>("SELECT * FROM gps_sessions WHERE status IN ('ativa','pausada') LIMIT 1");
  return r ? camelize<GpsSession>(r) : null;
}

export async function getSession(db: Db, id: string): Promise<GpsSession | null> {
  const r = await db.get<Record<string, unknown>>('SELECT * FROM gps_sessions WHERE id = ?', [id]);
  return r ? camelize<GpsSession>(r) : null;
}

export async function startSession(db: Db, vehicleId: string, tripId: string | null): Promise<string> {
  if (await openSession(db)) throw new DomainError('Já existe um registro de GPS aberto');
  const id = newId();
  const now = nowISO();
  await db.run(
    `INSERT INTO gps_sessions (id, trip_id, vehicle_id, started_at, status, distance_m, created_at) VALUES (?, ?, ?, ?, 'ativa', 0, ?)`,
    [id, tripId, vehicleId, now, now],
  );
  return id;
}

/** Applies new fixes to an active session. Ignored while paused or closed. Returns accepted count. */
export async function appendFixes(db: Db, sessionId: string, fixes: GpsFix[]): Promise<number> {
  return db.transaction(async () => {
    const s = await getSession(db, sessionId);
    if (!s || s.status !== 'ativa') return 0;
    let state: TrackState = {
      distanceM: s.distanceM,
      last: s.lastLat != null && s.lastLng != null && s.lastTs != null ? { lat: s.lastLat, lng: s.lastLng, accuracy: s.lastAccuracy, ts: s.lastTs } : null,
    };
    let accepted = 0;
    for (const f of [...fixes].sort((a, b) => a.ts - b.ts)) {
      const step = addFix(state, f);
      if (!step.accepted) continue;
      state = step.state;
      accepted++;
      await db.run('INSERT INTO gps_points (session_id, lat, lng, accuracy, ts) VALUES (?, ?, ?, ?, ?)', [sessionId, f.lat, f.lng, f.accuracy, f.ts]);
    }
    if (accepted) {
      await db.run('UPDATE gps_sessions SET distance_m = ?, last_lat = ?, last_lng = ?, last_accuracy = ?, last_ts = ? WHERE id = ?', [
        state.distanceM, state.last!.lat, state.last!.lng, state.last!.accuracy, state.last!.ts, sessionId,
      ]);
    }
    return accepted;
  });
}

/** Pausing forgets the last point, so the distance driven while paused is not counted on resume. */
export async function pauseSession(db: Db, id: string): Promise<void> {
  await db.run("UPDATE gps_sessions SET status = 'pausada', last_lat = NULL, last_lng = NULL, last_ts = NULL WHERE id = ? AND status = 'ativa'", [id]);
}

export async function resumeSession(db: Db, id: string): Promise<void> {
  await db.run("UPDATE gps_sessions SET status = 'ativa' WHERE id = ? AND status = 'pausada'", [id]);
}

/**
 * Closes the session and stores its distance as a GPS estimate. If the trip also has an
 * odometer reading, reports use the odometer and ignore this estimate.
 */
export async function endSession(db: Db, id: string, status: 'encerrada' | 'interrompida' = 'encerrada'): Promise<number> {
  return db.transaction(async () => {
    const s = await getSession(db, id);
    if (!s) throw new DomainError('Registro de GPS não encontrado');
    if (s.status === 'encerrada' || s.status === 'interrompida') return metersToKm(s.distanceM);
    await db.run('UPDATE gps_sessions SET status = ?, ended_at = ? WHERE id = ?', [status, nowISO(), id]);
    const km = metersToKm(s.distanceM);
    if (km > 0) {
      const date = s.startedAt ? todayISO(new Date(s.startedAt)) : todayISO();
      await db.run(
        `INSERT INTO mileage_records (id, vehicle_id, trip_id, date, source, distance_km, notes, created_at) VALUES (?, ?, ?, ?, 'gps', ?, ?, ?)
         ON CONFLICT(trip_id, source) WHERE trip_id IS NOT NULL DO UPDATE SET distance_km = mileage_records.distance_km + excluded.distance_km`,
        [newId(), s.vehicleId, s.tripId, date, km, status === 'interrompida' ? 'Registro interrompido pelo Android' : null, nowISO()],
      );
    }
    return km;
  });
}
