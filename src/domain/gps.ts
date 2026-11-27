/** GPS distance accumulation with filtering for bad fixes, jumps and a parked car. */

export interface GpsFix {
  lat: number;
  lng: number;
  /** Horizontal accuracy in metres (null if unknown). */
  accuracy: number | null;
  /** Epoch milliseconds. */
  ts: number;
}

export const GPS_RULES = {
  /** Fixes worse than this are ignored. */
  maxAccuracyM: 40,
  /** Faster than ~200 km/h between two fixes is treated as a jump. */
  maxSpeedMps: 55,
  /** Movements smaller than this (or than the fix accuracy) are treated as noise. */
  minStepM: 12,
};

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface TrackState {
  distanceM: number;
  last: GpsFix | null;
}

export type StepResult = { state: TrackState; accepted: boolean; reason?: 'impreciso' | 'salto' | 'parado' | 'fora_de_ordem' };

/** Feeds one fix into the tracker and returns the new state. Pure function. */
export function addFix(state: TrackState, fix: GpsFix, rules = GPS_RULES): StepResult {
  if (fix.accuracy != null && fix.accuracy > rules.maxAccuracyM) return { state, accepted: false, reason: 'impreciso' };
  if (!state.last) return { state: { distanceM: state.distanceM, last: fix }, accepted: true };
  if (fix.ts <= state.last.ts) return { state, accepted: false, reason: 'fora_de_ordem' };
  const d = haversineM(state.last, fix);
  const secs = (fix.ts - state.last.ts) / 1000;
  if (d / secs > rules.maxSpeedMps) return { state, accepted: false, reason: 'salto' };
  const noise = Math.max(rules.minStepM, fix.accuracy ?? 0, state.last.accuracy ?? 0);
  if (d < noise) return { state, accepted: false, reason: 'parado' };
  return { state: { distanceM: state.distanceM + d, last: fix }, accepted: true };
}

export function trackDistance(fixes: GpsFix[], rules = GPS_RULES): number {
  let state: TrackState = { distanceM: 0, last: null };
  for (const f of fixes) state = addFix(state, f, rules).state;
  return state.distanceM;
}

export function metersToKm(m: number): number {
  return Math.round(m / 100) / 10;
}
