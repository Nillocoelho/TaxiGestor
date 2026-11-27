import { newId, nowISO } from '@/domain/ids';
import { isValidTime } from '@/domain/dates';
import type { PaymentMethod } from '@/domain/money';
import { seatsFor, type SeatKey } from '@/domain/vehicles';
import type { Reservation, ReservationStatus, ReservationView } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelize, opt } from '../rows';
import { addStop, getTrip, listReservationViews } from './trips';
import { coordinatesFor } from './customers';

export interface ReservationInput {
  tripId: string;
  customerId: string;
  seatKey: SeatKey;
  pickupAddress?: string | null;
  dropoffAddress?: string | null;
  pickupTime?: string | null;
  fareCents: number;
  paymentMethod?: PaymentMethod | null;
  notes?: string | null;
}

export async function getReservation(db: Db, id: string): Promise<ReservationView | null> {
  const [r] = await listReservationViews(db, 'r.id = ?', [id]);
  return r ?? null;
}

async function assertSeatFree(db: Db, tripId: string, seatKey: SeatKey, ignoreReservationId?: string) {
  const t = await getTrip(db, tripId);
  if (!t) throw new DomainError('Viagem não encontrada');
  if (t.status !== 'agendada' && t.status !== 'em_andamento') throw new DomainError('Esta viagem não aceita reservas');
  const seats = seatsFor(t.seatLayout);
  if (!seats.includes(seatKey)) throw new DomainError('Este banco não existe neste carro');
  const taken = await db.get<{ id: string }>(
    "SELECT id FROM reservations WHERE trip_id = ? AND seat_key = ? AND status <> 'cancelado'",
    [tripId, seatKey],
  );
  if (taken && taken.id !== ignoreReservationId) throw new DomainError('Este banco já está reservado');
  if (await db.get('SELECT 1 FROM trip_seats WHERE trip_id = ? AND seat_key = ? AND blocked = 1', [tripId, seatKey])) {
    throw new DomainError('Este banco está bloqueado');
  }
  const used = await db.get<{ n: number }>(
    `SELECT (SELECT COUNT(*) FROM reservations WHERE trip_id = ? AND status <> 'cancelado' AND id <> ?)
          + (SELECT COUNT(*) FROM trip_seats WHERE trip_id = ? AND blocked = 1) AS n`,
    [tripId, ignoreReservationId ?? '', tripId],
  );
  if ((used?.n ?? 0) >= seats.length) throw new DomainError('A viagem está lotada');
  return t;
}

function validate(input: ReservationInput) {
  if (!Number.isInteger(input.fareCents) || input.fareCents < 0) throw new DomainError('Valor da passagem inválido');
  if (input.pickupTime && !isValidTime(input.pickupTime)) throw new DomainError('Horário de embarque inválido');
}

export async function createReservation(db: Db, input: ReservationInput): Promise<string> {
  validate(input);
  return db.transaction(async () => {
    await assertSeatFree(db, input.tripId, input.seatKey);
    if (await db.get("SELECT 1 FROM reservations WHERE trip_id = ? AND customer_id = ? AND status <> 'cancelado'", [input.tripId, input.customerId])) {
      throw new DomainError('Este passageiro já tem reserva nesta viagem');
    }
    const id = newId();
    const now = nowISO();
    await db.run(
      `INSERT INTO reservations (id, trip_id, customer_id, seat_key, pickup_address, dropoff_address, pickup_time, fare_cents, payment_method, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reservado', ?, ?, ?)`,
      [
        id, input.tripId, input.customerId, input.seatKey, opt(input.pickupAddress), opt(input.dropoffAddress), opt(input.pickupTime),
        input.fareCents, input.paymentMethod ?? null, opt(input.notes), now, now,
      ],
    );
    await syncStops(db, id);
    return id;
  });
}

/** Keeps the trip itinerary in step with the reservation's pick-up and drop-off addresses. */
async function syncStops(db: Db, reservationId: string) {
  const r = await db.get<Record<string, unknown>>('SELECT * FROM reservations WHERE id = ?', [reservationId]);
  if (!r) return;
  const res = camelize<Reservation>(r);
  const existing = await db.all<{ id: string; kind: string; trip_id: string }>(
    "SELECT id, kind, trip_id FROM trip_stops WHERE reservation_id = ? AND status <> 'cancelada'",
    [reservationId],
  );
  for (const [kind, address, time] of [
    ['embarque', res.pickupAddress, res.pickupTime],
    ['desembarque', res.dropoffAddress, null],
  ] as const) {
    const stop = existing.find((s) => s.kind === kind);
    if (res.status === 'cancelado' || !address) {
      if (stop) await db.run("UPDATE trip_stops SET status = 'cancelada' WHERE id = ?", [stop.id]);
    } else if (stop && stop.trip_id === res.tripId) {
      await db.run('UPDATE trip_stops SET address = ?, planned_time = ? WHERE id = ?', [address, time, stop.id]);
    } else {
      if (stop) await db.run("UPDATE trip_stops SET status = 'cancelada' WHERE id = ?", [stop.id]);
      const stopId = await addStop(db, { tripId: res.tripId, kind, address, plannedTime: time, reservationId });
      // Reuse a point recorded on an earlier boarding at this address, so Maps opens the exact spot.
      const known = await coordinatesFor(db, res.customerId, address);
      if (known) await db.run('UPDATE trip_stops SET lat = ?, lng = ? WHERE id = ?', [known.lat, known.lng, stopId]);
    }
  }
}

export async function updateReservation(db: Db, id: string, input: Omit<ReservationInput, 'tripId' | 'customerId'>): Promise<void> {
  validate({ ...input, tripId: '', customerId: '' });
  await db.transaction(async () => {
    const r = await getReservation(db, id);
    if (!r) throw new DomainError('Reserva não encontrada');
    if (r.status === 'cancelado') throw new DomainError('Esta reserva foi cancelada');
    if (input.seatKey !== r.seatKey) await assertSeatFree(db, r.tripId, input.seatKey, id);
    if (input.fareCents < r.paidCents) throw new DomainError('O valor não pode ser menor que o já pago');
    await db.run(
      `UPDATE reservations SET seat_key = ?, pickup_address = ?, dropoff_address = ?, pickup_time = ?, fare_cents = ?, payment_method = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [input.seatKey, opt(input.pickupAddress), opt(input.dropoffAddress), opt(input.pickupTime), input.fareCents, input.paymentMethod ?? null, opt(input.notes), nowISO(), id],
    );
    await syncStops(db, id);
  });
}

export async function changeSeat(db: Db, id: string, seatKey: SeatKey): Promise<void> {
  await db.transaction(async () => {
    const r = await getReservation(db, id);
    if (!r || r.status === 'cancelado') throw new DomainError('Reserva não encontrada');
    if (r.seatKey === seatKey) return;
    await assertSeatFree(db, r.tripId, seatKey, id);
    await db.run('UPDATE reservations SET seat_key = ?, updated_at = ? WHERE id = ?', [seatKey, nowISO(), id]);
  });
}

/**
 * Moves a reservation to another trip. The destination seat is validated first and
 * the whole move is one transaction, so the passenger is never left without a seat.
 */
export async function transferReservation(db: Db, id: string, toTripId: string, seatKey: SeatKey): Promise<void> {
  await db.transaction(async () => {
    const r = await getReservation(db, id);
    if (!r || r.status === 'cancelado') throw new DomainError('Reserva não encontrada');
    if (r.status !== 'reservado') throw new DomainError('Só é possível transferir passageiros que ainda não embarcaram');
    if (r.tripId === toTripId) return changeSeat(db, id, seatKey);
    const dest = await assertSeatFree(db, toTripId, seatKey);
    if (dest.status !== 'agendada') throw new DomainError('A viagem de destino precisa estar agendada');
    if (await db.get("SELECT 1 FROM reservations WHERE trip_id = ? AND customer_id = ? AND status <> 'cancelado'", [toTripId, r.customerId])) {
      throw new DomainError('O passageiro já tem reserva na viagem de destino');
    }
    await db.run('UPDATE reservations SET trip_id = ?, seat_key = ?, updated_at = ? WHERE id = ?', [toTripId, seatKey, nowISO(), id]);
    await syncStops(db, id);
  });
}

const NEXT: Partial<Record<ReservationStatus, ReservationStatus[]>> = {
  reservado: ['embarcado', 'cancelado'],
  embarcado: ['desembarcado', 'reservado'],
  desembarcado: ['embarcado'],
};

export async function setReservationStatus(db: Db, id: string, status: ReservationStatus): Promise<void> {
  await db.transaction(async () => {
    const r = await getReservation(db, id);
    if (!r) throw new DomainError('Reserva não encontrada');
    if (!NEXT[r.status]?.includes(status)) throw new DomainError('Mudança de situação não permitida');
    await db.run('UPDATE reservations SET status = ?, updated_at = ? WHERE id = ?', [status, nowISO(), id]);
    if (status === 'cancelado') await syncStops(db, id);
    const stopKind = status === 'embarcado' ? 'embarque' : status === 'desembarcado' ? 'desembarque' : null;
    if (stopKind) await db.run(`UPDATE trip_stops SET status = 'concluida' WHERE reservation_id = ? AND kind = ? AND status = 'pendente'`, [id, stopKind]);
  });
}

export const cancelReservation = (db: Db, id: string) => setReservationStatus(db, id, 'cancelado');

export async function reservationsForTrip(db: Db, tripId: string): Promise<ReservationView[]> {
  return listReservationViews(db, "r.trip_id = ? AND r.status <> 'cancelado' ORDER BY r.pickup_time, c.name", [tripId]);
}

/** Active reservations with money still to receive, oldest trips first. */
export async function pendingReservations(db: Db): Promise<(ReservationView & { tripDate: string; tripTime: string; tripDestination: string })[]> {
  const rows = await db.all<Record<string, unknown>>(
    `SELECT r.*, c.name AS customer_name, c.nickname AS customer_nickname, c.phone AS customer_phone,
            t.date AS trip_date, t.departure_time AS trip_time, t.destination AS trip_destination,
            (SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'ativo') AS paid_cents
       FROM reservations r JOIN customers c ON c.id = r.customer_id JOIN trips t ON t.id = r.trip_id
      WHERE r.status <> 'cancelado' AND t.status <> 'cancelada' AND r.fare_cents >
            (SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'ativo')
      ORDER BY t.date, t.departure_time`,
  );
  return rows.map((r) => camelize(r));
}
