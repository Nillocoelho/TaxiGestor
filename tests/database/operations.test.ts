/** @jest-environment node */
import { corolla, dbWithCar, migratedDb } from '../helpers/testDb';
import { migrate, LATEST_SCHEMA_VERSION } from '@/database/migrations';
import { createCustomer, customerStats, findDuplicates } from '@/database/repositories/customers';
import {
  cancelTrip,
  createTrip,
  finishTrip,
  findConflicts,
  listStops,
  reorderStops,
  setSeatBlocked,
  startTrip,
  tripSeats,
  getTrip,
} from '@/database/repositories/trips';
import {
  createReservation,
  transferReservation,
  changeSeat,
  setReservationStatus,
  getReservation,
} from '@/database/repositories/reservations';
import { financeSummary, registerPayment, reversePayment, addEntry, mileageTotal, entriesCsv } from '@/database/repositories/finance';
import { createDelivery, setDeliveryStatus } from '@/database/repositories/deliveries';
import { addFuel, addMaintenance, upcomingMaintenance, vehicleConsumption } from '@/database/repositories/vehicleCare';
import {
  createFirstVehicle,
  getActiveVehicle,
  listVehicles,
  planReplacement,
  replaceVehicle,
  deleteVehicle,
  vehicleStats,
  updateVehicle,
} from '@/database/repositories/vehicles';
import { appendFixes, endSession, pauseSession, resumeSession, startSession } from '@/database/repositories/gps';

const trip = (over: Partial<Parameters<typeof createTrip>[1]> = {}) => ({
  date: '2026-11-28',
  departureTime: '07:00',
  origin: 'João Pessoa',
  destination: 'Campina Grande',
  ...over,
});

describe('migrations', () => {
  it('applies once and is idempotent', async () => {
    const db = await migratedDb();
    expect(await migrate(db)).toBe(LATEST_SCHEMA_VERSION);
    const rows = await db.all<{ version: number }>('SELECT version FROM schema_migrations');
    expect(rows).toHaveLength(LATEST_SCHEMA_VERSION);
    expect((await db.get<{ foreign_keys: number }>('PRAGMA foreign_keys'))?.foreign_keys).toBe(1);
  });
});

describe('vehicles', () => {
  it('allows only one active vehicle', async () => {
    const { db } = await dbWithCar();
    await expect(createFirstVehicle(db, corolla())).rejects.toThrow('Já existe um veículo ativo');
    await expect(db.run("UPDATE vehicles SET status = 'ativo'")).resolves.toBeDefined();
    await expect(
      db.run(
        `INSERT INTO vehicles (id, brand, model, body_type, powertrain, fuel_type, seat_layout, started_at, status, created_at, updated_at)
         VALUES ('x','a','b','sedan','hibrido','flex','5_lugares','2025-01-01','ativo','n','n')`,
      ),
    ).rejects.toThrow(/UNIQUE/);
  });

  it('never deletes a vehicle with history', async () => {
    const { db, vehicleId } = await dbWithCar();
    await createTrip(db, trip());
    await expect(deleteVehicle(db, vehicleId)).rejects.toThrow();
  });

  it('blocks layout changes that would drop a reserved seat', async () => {
    const { db, vehicleId } = await dbWithCar();
    const t = await createTrip(db, trip());
    const c = await createCustomer(db, { name: 'Ana' });
    await createReservation(db, { tripId: t, customerId: c, seatKey: 'tc', fareCents: 4000 });
    await expect(updateVehicle(db, vehicleId, corolla({ seatLayout: '4_lugares' }))).rejects.toThrow('Não dá para mudar os bancos');
    await updateVehicle(db, vehicleId, corolla({ colorHex: '#000000' }));
    expect((await getTrip(db, t))!.vehicle.colorHex).toBe('#000000');
  });
});

describe('reservations', () => {
  it('prevents double booking, blocked seats and overbooking', async () => {
    const { db } = await dbWithCar();
    const t = await createTrip(db, trip());
    const [a, b, c, d, e] = await Promise.all(['Ana', 'Bia', 'Caio', 'Davi', 'Eva'].map((n) => createCustomer(db, { name: n })));
    await createReservation(db, { tripId: t, customerId: a, seatKey: 'fd', fareCents: 4000 });
    await expect(createReservation(db, { tripId: t, customerId: b, seatKey: 'fd', fareCents: 4000 })).rejects.toThrow('já está reservado');
    await expect(createReservation(db, { tripId: t, customerId: a, seatKey: 'te', fareCents: 4000 })).rejects.toThrow('já tem reserva');
    await setSeatBlocked(db, t, 'tc', true, 'Encomenda');
    await expect(createReservation(db, { tripId: t, customerId: b, seatKey: 'tc', fareCents: 4000 })).rejects.toThrow('bloqueado');
    await createReservation(db, { tripId: t, customerId: b, seatKey: 'te', fareCents: 4000 });
    await createReservation(db, { tripId: t, customerId: c, seatKey: 'td', fareCents: 4000 });
    await expect(createReservation(db, { tripId: t, customerId: d, seatKey: 'ud' as never, fareCents: 4000 })).rejects.toThrow('não existe');
    const seats = await tripSeats(db, (await getTrip(db, t))!);
    expect(seats.map((s) => (s.reservation ? 'R' : s.block ? 'B' : '-')).join('')).toBe('RRBR');
    void e;
  });

  it('changes seat and transfers atomically', async () => {
    const { db } = await dbWithCar();
    const t1 = await createTrip(db, trip({ pickup: undefined } as never));
    const t2 = await createTrip(db, trip({ date: '2026-11-29' }));
    const a = await createCustomer(db, { name: 'Ana' });
    const b = await createCustomer(db, { name: 'Bia' });
    const r = await createReservation(db, { tripId: t1, customerId: a, seatKey: 'fd', fareCents: 4000, pickupAddress: 'Rua A' });
    await changeSeat(db, r, 'te');
    expect((await getReservation(db, r))!.seatKey).toBe('te');
    await createReservation(db, { tripId: t2, customerId: b, seatKey: 'fd', fareCents: 4000 });
    await expect(transferReservation(db, r, t2, 'fd')).rejects.toThrow('já está reservado');
    // failed transfer left the original untouched
    expect((await getReservation(db, r))!.tripId).toBe(t1);
    await transferReservation(db, r, t2, 'td');
    expect((await getReservation(db, r))!.tripId).toBe(t2);
    expect((await listStops(db, t1)).some((s) => s.reservationId === r)).toBe(false);
    expect((await listStops(db, t2)).some((s) => s.reservationId === r && s.kind === 'embarque')).toBe(true);
  });

  it('keeps cancelled seat free for others', async () => {
    const { db } = await dbWithCar();
    const t = await createTrip(db, trip());
    const a = await createCustomer(db, { name: 'Ana' });
    const b = await createCustomer(db, { name: 'Bia' });
    const r = await createReservation(db, { tripId: t, customerId: a, seatKey: 'fd', fareCents: 4000 });
    await setReservationStatus(db, r, 'cancelado');
    await createReservation(db, { tripId: t, customerId: b, seatKey: 'fd', fareCents: 4000 });
  });
});

describe('trips', () => {
  it('detects time conflicts', async () => {
    const { db } = await dbWithCar();
    await createTrip(db, trip({ departureTime: '07:00', arrivalTime: '09:00' }));
    expect(await findConflicts(db, { date: '2026-11-28', departureTime: '08:30' })).toHaveLength(1);
    expect(await findConflicts(db, { date: '2026-11-28', departureTime: '09:30' })).toHaveLength(0);
  });

  it('runs one trip at a time and records odometer mileage', async () => {
    const { db, vehicleId } = await dbWithCar();
    const t1 = await createTrip(db, trip());
    const t2 = await createTrip(db, trip({ departureTime: '14:00' }));
    await startTrip(db, t1, 10100);
    await expect(startTrip(db, t2, null)).rejects.toThrow('em andamento');
    await expect(finishTrip(db, t1, 10050)).rejects.toThrow('menor que o inicial');
    await finishTrip(db, t1, 10230);
    expect(await mileageTotal(db, '2026-11-28', '2026-11-28')).toBe(130);
    expect((await getActiveVehicle(db))!.currentKm).toBe(10230);
    void vehicleId;
  });

  it('does not double count GPS and odometer for the same trip', async () => {
    const { db, vehicleId } = await dbWithCar();
    const t = await createTrip(db, trip({ date: '2026-11-27' }));
    await startTrip(db, t, 10000);
    const s = await startSession(db, vehicleId, t);
    const base = Date.parse('2026-11-27T10:00:00Z');
    await appendFixes(db, s, [
      { lat: -7.1, lng: -34.85, accuracy: 5, ts: base },
      { lat: -7.11, lng: -34.85, accuracy: 5, ts: base + 120_000 },
    ]);
    const km = await endSession(db, s);
    expect(km).toBeGreaterThan(1);
    await finishTrip(db, t, 10002);
    const date = (await db.get<{ date: string }>('SELECT date FROM mileage_records WHERE source = ?', ['gps']))!.date;
    expect(await mileageTotal(db, date, '2026-11-27')).toBe(2);
  });

  it('ignores distance driven while GPS is paused', async () => {
    const { db, vehicleId } = await dbWithCar();
    const s = await startSession(db, vehicleId, null);
    const base = 1_000_000;
    await appendFixes(db, s, [{ lat: -7.1, lng: -34.85, accuracy: 5, ts: base }]);
    await pauseSession(db, s);
    await appendFixes(db, s, [{ lat: -7.15, lng: -34.85, accuracy: 5, ts: base + 600_000 }]);
    await resumeSession(db, s);
    await appendFixes(db, s, [
      { lat: -7.2, lng: -34.85, accuracy: 5, ts: base + 1_200_000 },
      { lat: -7.201, lng: -34.85, accuracy: 5, ts: base + 1_210_000 },
    ]);
    const km = await endSession(db, s);
    expect(km).toBeCloseTo(0.1, 1);
  });

  it('cancelling a trip frees its reservations', async () => {
    const { db } = await dbWithCar();
    const t = await createTrip(db, trip());
    const a = await createCustomer(db, { name: 'Ana' });
    const r = await createReservation(db, { tripId: t, customerId: a, seatKey: 'fd', fareCents: 4000 });
    await cancelTrip(db, t);
    expect((await getReservation(db, r))!.status).toBe('cancelado');
  });

  it('validates stop order when reordering', async () => {
    const { db } = await dbWithCar();
    const t = await createTrip(db, trip());
    const a = await createCustomer(db, { name: 'Ana' });
    await createReservation(db, { tripId: t, customerId: a, seatKey: 'fd', fareCents: 4000, pickupAddress: 'Rua A', dropoffAddress: 'Rua B' });
    const stops = (await listStops(db, t)).filter((s) => s.kind !== 'destino');
    expect(stops.map((s) => s.kind)).toEqual(['embarque', 'desembarque']);
    await expect(reorderStops(db, t, [stops[1].id, stops[0].id])).rejects.toThrow('antes do embarque');
  });
});

describe('payments and finance', () => {
  async function setup() {
    const { db, vehicleId } = await dbWithCar();
    const t = await createTrip(db, trip({ date: '2026-11-27' }));
    const a = await createCustomer(db, { name: 'Ana' });
    const r = await createReservation(db, { tripId: t, customerId: a, seatKey: 'fd', fareCents: 4000 });
    return { db, vehicleId, t, a, r };
  }

  it('is idempotent and supports partial payments', async () => {
    const { db, r } = await setup();
    const p1 = await registerPayment(db, { reservationId: r, amountCents: 1500, method: 'pix', date: '2026-11-27', idempotencyKey: 'k1' });
    const again = await registerPayment(db, { reservationId: r, amountCents: 1500, method: 'pix', date: '2026-11-27', idempotencyKey: 'k1' });
    expect(again).toBe(p1);
    expect((await getReservation(db, r))!.paidCents).toBe(1500);
    await expect(registerPayment(db, { reservationId: r, amountCents: 3000, method: 'pix', idempotencyKey: 'k2' })).rejects.toThrow('maior que o saldo');
    await registerPayment(db, { reservationId: r, amountCents: 2500, method: 'dinheiro', date: '2026-11-27', idempotencyKey: 'k3' });
    const s = await financeSummary(db, '2026-11-27', '2026-11-27');
    expect(s.receivedCents).toBe(4000);
    expect(s.pendingCents).toBe(0);
    expect(s.expectedCents).toBe(4000);
  });

  it('reverses without deleting history', async () => {
    const { db, r } = await setup();
    const p = await registerPayment(db, { reservationId: r, amountCents: 4000, method: 'pix', date: '2026-11-27', idempotencyKey: 'k' });
    await reversePayment(db, p);
    const s = await financeSummary(db, '2026-11-27', '2026-11-27');
    expect(s.receivedCents).toBe(0);
    expect(s.pendingCents).toBe(4000);
    expect((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM financial_transactions'))!.n).toBe(1);
    expect(await entriesCsv(db, '2026-11-01', '2026-11-30')).toContain('estornado');
  });

  it('separates revenue, expenses and operational balance', async () => {
    const { db, r, vehicleId } = await setup();
    await registerPayment(db, { reservationId: r, amountCents: 4000, method: 'pix', date: '2026-11-27', idempotencyKey: 'k' });
    const d = await createDelivery(db, { senderName: 'Loja', description: 'Caixa', quantity: 1, dropoffAddress: 'Mangabeira', date: '2026-11-27', priceCents: 5000 });
    await registerPayment(db, { deliveryId: d, amountCents: 5000, method: 'dinheiro', date: '2026-11-27', idempotencyKey: 'kd' });
    await addFuel(db, { vehicleId, date: '2026-11-27', totalCents: 15000, liters: 25, odometerKm: 10300, fullTank: true });
    await addEntry(db, { kind: 'despesa', category: 'lavagem', amountCents: 2000, date: '2026-11-27' });
    const s = await financeSummary(db, '2026-11-27', '2026-11-27');
    expect(s).toMatchObject({ passengerRevenueCents: 4000, deliveryRevenueCents: 5000, expensesCents: 17000, operationalBalanceCents: -8000 });
    expect(s.expensesByCategory[0]).toEqual({ category: 'combustivel', cents: 15000 });
  });

  it('cannot pay a cancelled reservation', async () => {
    const { db, r } = await setup();
    await setReservationStatus(db, r, 'cancelado');
    await expect(registerPayment(db, { reservationId: r, amountCents: 100, method: 'pix', idempotencyKey: 'z' })).rejects.toThrow('cancelada');
  });
});

describe('deliveries', () => {
  it('follows the status flow and adds stops to the trip', async () => {
    const { db } = await dbWithCar();
    const t = await createTrip(db, trip());
    const d = await createDelivery(db, {
      senderName: 'Loja', description: 'Caixa', quantity: 2, pickupAddress: 'Centro', dropoffAddress: 'Bodocongó', date: '2026-11-28', priceCents: 5000, tripId: t,
    });
    expect((await listStops(db, t)).filter((s) => s.deliveryId === d).map((s) => s.kind)).toEqual(['coleta', 'entrega']);
    await expect(setDeliveryStatus(db, d, 'em_transporte')).rejects.toThrow();
    await setDeliveryStatus(db, d, 'coletado');
    await setDeliveryStatus(db, d, 'entregue');
    await expect(setDeliveryStatus(db, d, 'cancelado')).rejects.toThrow();
  });
});

describe('fuel and maintenance', () => {
  it('computes consumption and creates expenses once', async () => {
    const { db, vehicleId } = await dbWithCar();
    await addFuel(db, { vehicleId, date: '2026-11-01', totalCents: 20000, liters: 35, odometerKm: 10000, fullTank: true });
    await addFuel(db, { vehicleId, date: '2026-11-10', totalCents: 10000, liters: 10, odometerKm: 10300, fullTank: false });
    await addFuel(db, { vehicleId, date: '2026-11-20', totalCents: 15000, liters: 30, odometerKm: 10600, fullTank: true });
    expect((await vehicleConsumption(db, vehicleId)).kmPerLiter).toBeCloseTo(15);
    expect((await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM financial_transactions WHERE category = 'combustivel'"))!.n).toBe(3);
  });

  it('lists upcoming maintenance by km and date', async () => {
    const { db, vehicleId } = await dbWithCar();
    await addMaintenance(db, { vehicleId, date: '2026-10-01', odometerKm: 10000, category: 'troca_oleo', costCents: 30000, nextKm: 11000 });
    await addMaintenance(db, { vehicleId, date: '2026-10-05', odometerKm: 10050, category: 'revisao', costCents: 0, nextDate: '2026-11-01' });
    const up = await upcomingMaintenance(db, vehicleId, 10800, '2026-11-27');
    expect(up.map((u) => u.record.category)).toEqual(['revisao', 'troca_oleo']);
    expect(up[0].overdue).toBe(true);
    expect(up[1].kmLeft).toBe(200);
  });
});

describe('vehicle replacement', () => {
  it('archives the old car, moves future trips and keeps history', async () => {
    const { db, vehicleId } = await dbWithCar();
    const past = await createTrip(db, trip({ date: '2026-11-20' }));
    await startTrip(db, past, 10000);
    await finishTrip(db, past, 10200);
    const future = await createTrip(db, trip({ date: '2026-12-05' }));
    await addFuel(db, { vehicleId, date: '2026-11-20', totalCents: 10000, liters: 20, odometerKm: 10200, fullTank: true });

    const res = await replaceVehicle(db, {
      endDate: '2026-11-27',
      finalKm: 58000,
      newVehicle: corolla({ model: 'Corolla Cross Hybrid', bodyType: 'suv', initialKm: 15, startedAt: '2026-11-27', plate: 'XYZ1A23' }),
    });
    expect(res.movedTrips).toBe(1);
    const vehicles = await listVehicles(db);
    expect(vehicles.map((v) => v.status)).toEqual(['ativo', 'arquivado']);
    expect((await getTrip(db, past))!.vehicleId).toBe(vehicleId);
    expect((await getTrip(db, past))!.vehicle.model).toBe('Corolla Hybrid');
    expect((await getTrip(db, future))!.vehicle.model).toBe('Corolla Cross Hybrid');
    const old = vehicles.find((v) => v.id === vehicleId)!;
    const stats = await vehicleStats(db, old);
    expect(stats.fuelCents).toBe(10000);
    expect(stats.trips).toBe(1);
    expect(stats.kmDriven).toBe(48000);
  });

  it('refuses when a future trip would not fit or something is running', async () => {
    const { db } = await dbWithCar();
    const t = await createTrip(db, trip({ date: '2026-12-05' }));
    const a = await createCustomer(db, { name: 'Ana' });
    await createReservation(db, { tripId: t, customerId: a, seatKey: 'tc', fareCents: 4000 });
    const plan = await planReplacement(db, '4_lugares');
    expect(plan.issues).toHaveLength(1);
    await expect(replaceVehicle(db, { endDate: '2026-11-27', finalKm: 20000, newVehicle: corolla({ seatLayout: '4_lugares' }) })).rejects.toThrow('Reorganize');
    expect((await listVehicles(db)).length).toBe(1);

    const now = await createTrip(db, trip({ date: '2026-11-27' }));
    await startTrip(db, now, null);
    await expect(replaceVehicle(db, { endDate: '2026-11-27', finalKm: 20000, newVehicle: corolla() })).rejects.toThrow('em andamento');
  });
});

describe('customers', () => {
  it('finds duplicates and computes stats', async () => {
    const { db } = await dbWithCar();
    const a = await createCustomer(db, { name: 'Maria Souza', phone: '(83) 98800-1122' });
    expect(await findDuplicates(db, { name: 'maria souza' })).toHaveLength(1);
    expect(await findDuplicates(db, { name: 'Outra', phone: '83988001122' })).toHaveLength(1);
    const t = await createTrip(db, trip());
    const r = await createReservation(db, { tripId: t, customerId: a, seatKey: 'fd', fareCents: 4000 });
    await registerPayment(db, { reservationId: r, amountCents: 1000, method: 'pix', idempotencyKey: 'x' });
    expect(await customerStats(db, a)).toMatchObject({ trips: 1, paidCents: 1000, pendingCents: 3000 });
  });
});
