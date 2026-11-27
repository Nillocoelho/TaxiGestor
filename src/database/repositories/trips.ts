import { newId, nowISO } from '@/domain/ids';
import { isValidISODate, isValidTime, timeToMinutes, todayISO, nowTime } from '@/domain/dates';
import { seatsFor, type SeatKey } from '@/domain/vehicles';
import type { ReservationView, Trip, TripSeatBlock, TripStatus, TripStop, StopKind } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelize, camelizeAll, opt } from '../rows';
import { bumpOdometer, getActiveVehicle, snapshotOf } from './vehicles';

export interface TripInput {
  date: string;
  departureTime: string;
  arrivalTime?: string | null;
  origin: string;
  destination: string;
  notes?: string | null;
}

function mapTrip(r: Record<string, unknown>): Trip {
  const t = camelize<Trip & { vehicleSnapshot: string }>(r);
  const { vehicleSnapshot, ...rest } = t;
  return { ...rest, vehicle: JSON.parse(vehicleSnapshot) };
}

export async function getTrip(db: Db, id: string): Promise<Trip | null> {
  const r = await db.get<Record<string, unknown>>('SELECT * FROM trips WHERE id = ?', [id]);
  return r ? mapTrip(r) : null;
}

export async function listTrips(db: Db, opts: { from?: string; to?: string; status?: TripStatus[]; vehicleId?: string } = {}): Promise<Trip[]> {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (opts.from) {
    where.push('date >= ?');
    params.push(opts.from);
  }
  if (opts.to) {
    where.push('date <= ?');
    params.push(opts.to);
  }
  if (opts.vehicleId) {
    where.push('vehicle_id = ?');
    params.push(opts.vehicleId);
  }
  if (opts.status?.length) where.push(`status IN (${opts.status.map((s) => `'${s}'`).join(',')})`);
  const rows = await db.all<Record<string, unknown>>(
    `SELECT * FROM trips ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date, departure_time`,
    params,
  );
  return rows.map(mapTrip);
}

/** Next trip that is running, or the earliest scheduled one from now on. */
export async function nextTrip(db: Db, now: Date = new Date()): Promise<Trip | null> {
  const running = await db.get<Record<string, unknown>>("SELECT * FROM trips WHERE status = 'em_andamento'");
  if (running) return mapTrip(running);
  const today = todayISO(now);
  const r = await db.get<Record<string, unknown>>(
    `SELECT * FROM trips WHERE status = 'agendada' AND (date > ? OR (date = ? AND departure_time >= ?))
      ORDER BY date, departure_time LIMIT 1`,
    [today, today, minusMinutes(nowTime(now), 60)],
  );
  return r ? mapTrip(r) : null;
}

const minusMinutes = (t: string, m: number) => {
  const v = Math.max(0, timeToMinutes(t) - m);
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};

function validate(input: TripInput) {
  if (!isValidISODate(input.date)) throw new DomainError('Data inválida');
  if (!isValidTime(input.departureTime)) throw new DomainError('Horário de saída inválido');
  if (input.arrivalTime && !isValidTime(input.arrivalTime)) throw new DomainError('Horário de chegada inválido');
  if (!opt(input.origin)) throw new DomainError('Informe a origem');
  if (!opt(input.destination)) throw new DomainError('Informe o destino');
}

/** Trips on the same day whose time windows overlap. Without an arrival time we assume 90 minutes. */
export async function findConflicts(db: Db, input: Pick<TripInput, 'date' | 'departureTime' | 'arrivalTime'>, excludeId?: string): Promise<Trip[]> {
  const sameDay = (await listTrips(db, { from: input.date, to: input.date, status: ['agendada', 'em_andamento'] })).filter(
    (t) => t.id !== excludeId,
  );
  const win = (dep: string, arr?: string | null) => {
    const s = timeToMinutes(dep);
    const e = arr ? timeToMinutes(arr) : s + 90;
    return [s, e > s ? e : s + 90] as const;
  };
  const [s, e] = win(input.departureTime, input.arrivalTime);
  return sameDay.filter((t) => {
    const [ts, te] = win(t.departureTime, t.arrivalTime);
    return s < te && ts < e;
  });
}

export async function createTrip(db: Db, input: TripInput): Promise<string> {
  validate(input);
  const v = await getActiveVehicle(db);
  if (!v) throw new DomainError('Cadastre um veículo antes de criar viagens');
  const id = newId();
  const now = nowISO();
  await db.run(
    `INSERT INTO trips (id, vehicle_id, date, departure_time, arrival_time, origin, destination, notes, status, vehicle_snapshot, seat_layout, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'agendada', ?, ?, ?, ?)`,
    [
      id, v.id, input.date, input.departureTime, opt(input.arrivalTime), input.origin.trim(), input.destination.trim(), opt(input.notes),
      JSON.stringify(snapshotOf(v)), v.seatLayout, now, now,
    ],
  );
  await db.run(`INSERT INTO trip_stops (id, trip_id, kind, address, position, status, created_at) VALUES (?, ?, 'destino', ?, 1000, 'pendente', ?)`, [
    newId(), id, input.destination.trim(), now,
  ]);
  return id;
}

export async function updateTrip(db: Db, id: string, input: TripInput): Promise<void> {
  validate(input);
  const t = await getTrip(db, id);
  if (!t) throw new DomainError('Viagem não encontrada');
  if (t.status === 'concluida' || t.status === 'cancelada') throw new DomainError('Esta viagem já foi encerrada');
  await db.transaction(async () => {
    await db.run(
      `UPDATE trips SET date = ?, departure_time = ?, arrival_time = ?, origin = ?, destination = ?, notes = ?, updated_at = ? WHERE id = ?`,
      [input.date, input.departureTime, opt(input.arrivalTime), input.origin.trim(), input.destination.trim(), opt(input.notes), nowISO(), id],
    );
    await db.run(`UPDATE trip_stops SET address = ? WHERE trip_id = ? AND kind = 'destino'`, [input.destination.trim(), id]);
  });
}

/** Copies a trip (route and times, no passengers) to another date. */
export async function duplicateTrip(db: Db, id: string, date: string): Promise<string> {
  const t = await getTrip(db, id);
  if (!t) throw new DomainError('Viagem não encontrada');
  return createTrip(db, { date, departureTime: t.departureTime, arrivalTime: t.arrivalTime, origin: t.origin, destination: t.destination, notes: t.notes });
}

/**
 * Cancels the trip and all its active reservations. Payments already received stay as income
 * unless `reversePayments` is set (money given back), in which case they are reversed too.
 */
export async function cancelTrip(db: Db, id: string, opts: { reversePayments?: boolean } = {}): Promise<void> {
  await db.transaction(async () => {
    const t = await getTrip(db, id);
    if (!t) throw new DomainError('Viagem não encontrada');
    if (t.status !== 'agendada') throw new DomainError('Só é possível cancelar viagens agendadas');
    const now = nowISO();
    if (opts.reversePayments) {
      const paid = await db.all<{ id: string }>(
        `SELECT p.id FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE r.trip_id = ? AND p.status = 'ativo'`,
        [id],
      );
      for (const p of paid) {
        await db.run("UPDATE payments SET status = 'estornado' WHERE id = ?", [p.id]);
        await db.run(
          "UPDATE financial_transactions SET status = 'estornado', reversed_at = ?, updated_at = ? WHERE source_type = 'payment' AND source_id = ?",
          [now, now, p.id],
        );
      }
    }
    await db.run(`UPDATE reservations SET status = 'cancelado', updated_at = ? WHERE trip_id = ? AND status <> 'cancelado'`, [now, id]);
    await db.run(`UPDATE trip_stops SET status = 'cancelada' WHERE trip_id = ?`, [id]);
    await db.run(`UPDATE deliveries SET trip_id = NULL, updated_at = ? WHERE trip_id = ?`, [now, id]);
    await db.run(`UPDATE trips SET status = 'cancelada', updated_at = ? WHERE id = ?`, [now, id]);
  });
}

export async function startTrip(db: Db, id: string, startKm: number | null): Promise<void> {
  await db.transaction(async () => {
    const t = await getTrip(db, id);
    if (!t) throw new DomainError('Viagem não encontrada');
    if (t.status !== 'agendada') throw new DomainError('Esta viagem não está agendada');
    if (await db.get("SELECT 1 FROM trips WHERE status = 'em_andamento'")) throw new DomainError('Já existe uma viagem em andamento. Finalize-a primeiro.');
    if (startKm != null) await assertOdometer(db, t.vehicleId, startKm);
    await db.run(`UPDATE trips SET status = 'em_andamento', start_km = ?, started_at = ?, updated_at = ? WHERE id = ?`, [
      startKm, nowISO(), nowISO(), id,
    ]);
    if (startKm != null) await bumpOdometer(db, t.vehicleId, startKm);
  });
}

async function assertOdometer(db: Db, vehicleId: string, km: number) {
  if (!Number.isFinite(km) || km < 0) throw new DomainError('Quilometragem inválida');
  const v = await db.get<{ initial_km: number }>('SELECT initial_km FROM vehicles WHERE id = ?', [vehicleId]);
  if (v && km < v.initial_km) throw new DomainError('O hodômetro não pode ser menor que a quilometragem inicial do carro');
}

/**
 * Finishes the trip. A confirmed odometer distance is stored as the trip's mileage;
 * a GPS estimate (if any) is kept separately and never added on top of it.
 */
export async function finishTrip(db: Db, id: string, endKm: number | null): Promise<void> {
  await db.transaction(async () => {
    const t = await getTrip(db, id);
    if (!t) throw new DomainError('Viagem não encontrada');
    if (t.status !== 'em_andamento') throw new DomainError('Esta viagem não está em andamento');
    if (endKm != null) {
      await assertOdometer(db, t.vehicleId, endKm);
      if (t.startKm != null && endKm < t.startKm) throw new DomainError('O hodômetro final é menor que o inicial');
    }
    const now = nowISO();
    await db.run(`UPDATE trips SET status = 'concluida', end_km = ?, finished_at = ?, updated_at = ? WHERE id = ?`, [endKm, now, now, id]);
    await db.run(`UPDATE reservations SET status = 'desembarcado', updated_at = ? WHERE trip_id = ? AND status = 'embarcado'`, [now, id]);
    if (endKm != null) {
      await bumpOdometer(db, t.vehicleId, endKm);
      if (t.startKm != null) {
        await db.run(
          `INSERT INTO mileage_records (id, vehicle_id, trip_id, date, source, start_km, end_km, distance_km, created_at)
           VALUES (?, ?, ?, ?, 'hodometro', ?, ?, ?, ?)
           ON CONFLICT(trip_id, source) WHERE trip_id IS NOT NULL DO UPDATE SET start_km = excluded.start_km, end_km = excluded.end_km, distance_km = excluded.distance_km`,
          [newId(), t.vehicleId, id, t.date, t.startKm, endKm, endKm - t.startKm, now],
        );
      }
    }
  });
}

// ---- Seats -----------------------------------------------------------------

export interface SeatState {
  seatKey: SeatKey;
  reservation: ReservationView | null;
  block: TripSeatBlock | null;
}

export async function listReservationViews(db: Db, where: string, params: (string | number)[]): Promise<ReservationView[]> {
  const rows = await db.all<Record<string, unknown>>(
    `SELECT r.*, c.name AS customer_name, c.nickname AS customer_nickname, c.phone AS customer_phone,
            (SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'ativo') AS paid_cents
       FROM reservations r JOIN customers c ON c.id = r.customer_id
      WHERE ${where}`,
    params,
  );
  return camelizeAll<ReservationView>(rows);
}

export async function tripSeats(db: Db, trip: Trip): Promise<SeatState[]> {
  const res = await listReservationViews(db, "r.trip_id = ? AND r.status <> 'cancelado'", [trip.id]);
  const blocks = await db.all<{ seat_key: SeatKey; block_reason: string | null }>(
    'SELECT seat_key, block_reason FROM trip_seats WHERE trip_id = ? AND blocked = 1',
    [trip.id],
  );
  return seatsFor(trip.seatLayout).map((seatKey) => {
    const b = blocks.find((x) => x.seat_key === seatKey);
    return { seatKey, reservation: res.find((r) => r.seatKey === seatKey) ?? null, block: b ? { seatKey, reason: b.block_reason } : null };
  });
}

export async function setSeatBlocked(db: Db, tripId: string, seatKey: SeatKey, blocked: boolean, reason?: string | null): Promise<void> {
  await db.transaction(async () => {
    const t = await getTrip(db, tripId);
    if (!t) throw new DomainError('Viagem não encontrada');
    if (!seatsFor(t.seatLayout).includes(seatKey)) throw new DomainError('Este banco não existe neste carro');
    if (blocked && (await db.get("SELECT 1 FROM reservations WHERE trip_id = ? AND seat_key = ? AND status <> 'cancelado'", [tripId, seatKey]))) {
      throw new DomainError('Este banco já está reservado');
    }
    await db.run(
      `INSERT INTO trip_seats (trip_id, seat_key, blocked, block_reason) VALUES (?, ?, ?, ?)
       ON CONFLICT(trip_id, seat_key) DO UPDATE SET blocked = excluded.blocked, block_reason = excluded.block_reason`,
      [tripId, seatKey, blocked ? 1 : 0, blocked ? opt(reason) : null],
    );
  });
}

// ---- Stops -----------------------------------------------------------------

export async function listStops(db: Db, tripId: string): Promise<TripStop[]> {
  return camelizeAll<TripStop>(await db.all("SELECT * FROM trip_stops WHERE trip_id = ? AND status <> 'cancelada' ORDER BY position", [tripId]));
}

export async function addStop(
  db: Db,
  s: { tripId: string; kind: StopKind; address: string; plannedTime?: string | null; reservationId?: string | null; deliveryId?: string | null },
): Promise<string> {
  const address = opt(s.address);
  if (!address) throw new DomainError('Informe o endereço da parada');
  const last = await db.get<{ p: number | null }>("SELECT MAX(position) AS p FROM trip_stops WHERE trip_id = ? AND kind <> 'destino'", [s.tripId]);
  const id = newId();
  await db.run(
    `INSERT INTO trip_stops (id, trip_id, kind, address, position, planned_time, reservation_id, delivery_id, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?)`,
    [id, s.tripId, s.kind, address, (last?.p ?? 0) + 10, opt(s.plannedTime), s.reservationId ?? null, s.deliveryId ?? null, nowISO()],
  );
  return id;
}

/** Checks that each drop-off comes after its pick-up and each delivery after its collection. */
export function validateStopOrder(stops: Pick<TripStop, 'id' | 'kind' | 'reservationId' | 'deliveryId'>[]): string | null {
  const seen = new Set<string>();
  for (const s of stops) {
    if (s.kind === 'embarque' && s.reservationId) seen.add(`r:${s.reservationId}`);
    if (s.kind === 'coleta' && s.deliveryId) seen.add(`d:${s.deliveryId}`);
    if (s.kind === 'desembarque' && s.reservationId && hasPair(stops, 'embarque', 'reservationId', s.reservationId) && !seen.has(`r:${s.reservationId}`)) {
      return 'Um desembarque ficou antes do embarque do mesmo passageiro';
    }
    if (s.kind === 'entrega' && s.deliveryId && hasPair(stops, 'coleta', 'deliveryId', s.deliveryId) && !seen.has(`d:${s.deliveryId}`)) {
      return 'Uma entrega ficou antes da coleta da mesma encomenda';
    }
  }
  return null;
}

const hasPair = (stops: Pick<TripStop, 'kind' | 'reservationId' | 'deliveryId'>[], kind: StopKind, key: 'reservationId' | 'deliveryId', id: string) =>
  stops.some((x) => x.kind === kind && x[key] === id);

/** Saves a new manual order. The final destination always stays last. */
export async function reorderStops(db: Db, tripId: string, orderedIds: string[]): Promise<void> {
  const stops = await listStops(db, tripId);
  const byId = new Map(stops.map((s) => [s.id, s]));
  const ordered = orderedIds.map((id) => byId.get(id)).filter((s): s is TripStop => !!s && s.kind !== 'destino');
  const problem = validateStopOrder(ordered);
  if (problem) throw new DomainError(problem);
  await db.transaction(async () => {
    for (let i = 0; i < ordered.length; i++) await db.run('UPDATE trip_stops SET position = ? WHERE id = ?', [(i + 1) * 10, ordered[i].id]);
  });
}

export async function setStopDone(db: Db, stopId: string, done: boolean): Promise<void> {
  await db.run(`UPDATE trip_stops SET status = ? WHERE id = ? AND status <> 'cancelada'`, [done ? 'concluida' : 'pendente', stopId]);
}
