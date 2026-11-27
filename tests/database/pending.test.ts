/** @jest-environment node */
import { dbWithCar, corolla } from '../helpers/testDb';
import { planEncryption, keyPragma, attachEncryptedSql } from '@/database/encryption';
import { cancelTrip, createTrip, listStops } from '@/database/repositories/trips';
import { createReservation } from '@/database/repositories/reservations';
import { createCustomer, addExtraAddress, listExtraAddresses, recordBoardingLocation, removeExtraAddress, coordinatesFor } from '@/database/repositories/customers';
import { financeSummary, registerPayment } from '@/database/repositories/finance';
import { addCharge, deleteCharge, energyEfficiency, listCharges } from '@/database/repositories/vehicleCare';
import { getActiveVehicle, updateVehicle, vehicleStats } from '@/database/repositories/vehicles';
import { parseCommand } from '@/domain/voice/parser';
import { executePlan, planCommand } from '@/services/voiceAssistant';

const TODAY = '2026-11-27';

describe('database encryption plan', () => {
  it('opens new or encrypted files, migrates plain data, skips without SQLCipher', () => {
    expect(planEncryption({ cipherAvailable: false, plainReadable: true, tableCount: 9 })).toBe('sem_suporte');
    expect(planEncryption({ cipherAvailable: true, plainReadable: true, tableCount: 0 })).toBe('abrir');
    expect(planEncryption({ cipherAvailable: true, plainReadable: false, tableCount: 0 })).toBe('abrir');
    expect(planEncryption({ cipherAvailable: true, plainReadable: true, tableCount: 21 })).toBe('migrar');
  });
  it('builds raw-key pragmas and rejects malformed keys', () => {
    const k = 'a'.repeat(64);
    expect(keyPragma(k)).toBe(`PRAGMA key = "x'${k}'";`);
    expect(attachEncryptedSql("/data/it's.db", k)).toContain("'/data/it''s.db'");
    expect(() => keyPragma("abc'; DROP TABLE x;--")).toThrow();
  });
});

describe('cancel trip with refunds', () => {
  async function setup() {
    const { db } = await dbWithCar();
    const t = await createTrip(db, { date: TODAY, departureTime: '18:00', origin: 'JP', destination: 'CG' });
    const c = await createCustomer(db, { name: 'Ana' });
    const r = await createReservation(db, { tripId: t, customerId: c, seatKey: 'fd', fareCents: 4000 });
    await registerPayment(db, { reservationId: r, amountCents: 4000, method: 'pix', date: TODAY, idempotencyKey: 'k' });
    return { db, t };
  }
  it('keeps income by default', async () => {
    const { db, t } = await setup();
    await cancelTrip(db, t);
    expect((await financeSummary(db, TODAY, TODAY)).receivedCents).toBe(4000);
  });
  it('reverses payments when the money was given back', async () => {
    const { db, t } = await setup();
    await cancelTrip(db, t, { reversePayments: true });
    expect((await financeSummary(db, TODAY, TODAY)).receivedCents).toBe(0);
    expect((await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM payments WHERE status = 'estornado'"))!.n).toBe(1);
  });
});

describe('electric charging', () => {
  it('records charges as energy expenses and computes km/kWh', async () => {
    const { db, vehicleId } = await dbWithCar();
    await updateVehicle(db, vehicleId, corolla({ powertrain: 'eletrico', fuelType: 'eletricidade' }));
    await addCharge(db, { vehicleId, date: '2026-11-01', kwh: 40, totalCents: 4000, odometerKm: 10000 });
    await addCharge(db, { vehicleId, date: '2026-11-10', kwh: 20, totalCents: 0, odometerKm: 10150 });
    const last = await addCharge(db, { vehicleId, date: '2026-11-20', kwh: 30, totalCents: 3000, odometerKm: 10350 });
    const eff = energyEfficiency(await listCharges(db, vehicleId));
    expect(eff.kmPerKwh).toBeCloseTo(350 / 50);
    const s = await financeSummary(db, '2026-11-01', '2026-11-30');
    expect(s.expensesByCategory).toEqual([{ category: 'energia', cents: 7000 }]);
    expect((await vehicleStats(db, (await getActiveVehicle(db))!)).fuelCents).toBe(7000);
    await deleteCharge(db, last);
    expect((await financeSummary(db, '2026-11-01', '2026-11-30')).expensesCents).toBe(4000);
    await expect(addCharge(db, { vehicleId, date: '2026-11-21', kwh: 0, totalCents: 0, odometerKm: null })).rejects.toThrow('kWh');
  });
  it('needs two readings for efficiency', () => {
    expect(energyEfficiency([{ odometerKm: 100, kwh: 10 }]).kmPerKwh).toBeNull();
  });
});

describe('addresses and boarding coordinates', () => {
  it('manages extra addresses without duplicates', async () => {
    const { db } = await dbWithCar();
    const c = await createCustomer(db, { name: 'Ana', address: 'Rua A, 10' });
    const a = await addExtraAddress(db, c, 'Av. B, 200', 'Trabalho');
    await expect(addExtraAddress(db, c, 'av. b, 200')).rejects.toThrow('já está cadastrado');
    expect((await listExtraAddresses(db, c)).map((x) => x.label)).toEqual(['Trabalho']);
    await removeExtraAddress(db, a);
    expect(await listExtraAddresses(db, c)).toEqual([]);
  });

  it('saves the boarding point and reuses it on the next trip', async () => {
    const { db } = await dbWithCar();
    const c = await createCustomer(db, { name: 'Ana', address: 'Rua A, 10' });
    const t1 = await createTrip(db, { date: TODAY, departureTime: '07:00', origin: 'JP', destination: 'CG' });
    const r1 = await createReservation(db, { tripId: t1, customerId: c, seatKey: 'fd', fareCents: 0, pickupAddress: 'Rua A, 10' });
    await recordBoardingLocation(db, r1, -7.12, -34.86);
    expect((await listStops(db, t1)).find((s) => s.kind === 'embarque')).toMatchObject({ lat: -7.12, lng: -34.86 });
    expect(await coordinatesFor(db, c, 'rua a 10')).toEqual({ lat: -7.12, lng: -34.86 });

    const t2 = await createTrip(db, { date: '2026-11-28', departureTime: '07:00', origin: 'JP', destination: 'CG' });
    await createReservation(db, { tripId: t2, customerId: c, seatKey: 'fd', fareCents: 0, pickupAddress: 'Rua A, 10' });
    expect((await listStops(db, t2)).find((s) => s.kind === 'embarque')).toMatchObject({ lat: -7.12, lng: -34.86 });
  });

  it('stores a new pickup address as an extra address with its point', async () => {
    const { db } = await dbWithCar();
    const c = await createCustomer(db, { name: 'Ana', address: 'Rua A, 10' });
    const t = await createTrip(db, { date: TODAY, departureTime: '07:00', origin: 'JP', destination: 'CG' });
    const r = await createReservation(db, { tripId: t, customerId: c, seatKey: 'fd', fareCents: 0, pickupAddress: 'Shopping X' });
    await recordBoardingLocation(db, r, -7.2, -34.9);
    expect(await listExtraAddresses(db, c)).toEqual([expect.objectContaining({ address: 'Shopping X', lat: -7.2, lng: -34.9, label: 'Embarque' })]);
  });
});

describe('voice freight', () => {
  it('opens the freight form after confirming', async () => {
    const { db } = await dbWithCar();
    const plan = await planCommand(db, parseCommand('Registre um frete de cinquenta reais para Mangabeira', TODAY), TODAY);
    if (plan.type !== 'confirmar') throw new Error(plan.type);
    const out = await executePlan(db, plan, {}, TODAY);
    expect(out.route).toMatch(/^\/frete\/editar\?id=/);
  });
  it('understands recharge expenses', () => {
    expect(parseCommand('Gastei trinta reais com recarga', TODAY).entities.category).toBe('energia');
  });
});
