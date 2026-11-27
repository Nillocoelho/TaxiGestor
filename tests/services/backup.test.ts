/** @jest-environment node */
import { randomBytes } from 'node:crypto';
import { dbWithCar, migratedDb } from '../helpers/testDb';
import { buildSnapshot, decryptBackup, encryptSnapshot, restoreSnapshot, summarizeSnapshot } from '@/services/backupCore';
import { createCustomer, listCustomers } from '@/database/repositories/customers';
import { createTrip } from '@/database/repositories/trips';
import { createReservation } from '@/database/repositories/reservations';
import { registerPayment, financeSummary } from '@/database/repositories/finance';
import { setVehiclePhoto } from '@/database/repositories/vehicles';
import { base64ToBytes, bytesToBase64, utf8Decode, utf8Encode } from '@/utils/encoding';

const rnd = (n: number) => new Uint8Array(randomBytes(n));

describe('base64', () => {
  it('round-trips every length', () => {
    for (let n = 0; n < 20; n++) {
      const b = rnd(n);
      expect(Array.from(base64ToBytes(bytesToBase64(b)))).toEqual(Array.from(b));
      expect(bytesToBase64(b)).toBe(Buffer.from(b).toString('base64'));
    }
  });
  it('encodes UTF-8 like Node', () => {
    const s = 'João · Corolla 🚕 ação';
    expect(Buffer.from(utf8Encode(s)).toString('utf8')).toBe(s);
    expect(utf8Decode(new Uint8Array(Buffer.from(s, 'utf8')))).toBe(s);
  });
});

describe('backup', () => {
  async function source() {
    const { db, vehicleId } = await dbWithCar();
    await setVehiclePhoto(db, vehicleId, 'fotos/carro.jpg');
    const c = await createCustomer(db, { name: 'Maria Souza', phone: '83988001122' });
    const t = await createTrip(db, { date: '2026-11-27', departureTime: '07:00', origin: 'JP', destination: 'CG' });
    const r = await createReservation(db, { tripId: t, customerId: c, seatKey: 'fd', fareCents: 4000, pickupAddress: 'Rua A' });
    await registerPayment(db, { reservationId: r, amountCents: 4000, method: 'pix', date: '2026-11-27', idempotencyKey: 'k' });
    return db;
  }

  it('moves all data and photos to another phone', async () => {
    const db = await source();
    const snap = await buildSnapshot(db, async (rel) => (rel === 'fotos/carro.jpg' ? 'AAEC' : null));
    const file = await encryptSnapshot(snap, 'senha-forte', rnd);
    expect(file).not.toContain('Maria');

    const target = await migratedDb();
    const written: Record<string, string> = {};
    const restored = await decryptBackup(file, 'senha-forte');
    expect(summarizeSnapshot(restored)).toMatchObject({ vehicles: 1, customers: 1, trips: 1, photos: 1 });
    await restoreSnapshot(target, restored, async (rel, b64) => {
      written[rel] = b64;
    });
    expect(written).toEqual({ 'fotos/carro.jpg': 'AAEC' });
    expect((await listCustomers(target))[0].name).toBe('Maria Souza');
    expect((await financeSummary(target, '2026-11-27', '2026-11-27')).receivedCents).toBe(4000);
  });

  it('rejects a wrong password and foreign files', async () => {
    const db = await source();
    const file = await encryptSnapshot(await buildSnapshot(db, async () => null), 'senha-forte', rnd);
    await expect(decryptBackup(file, 'errada1')).rejects.toThrow('Senha incorreta');
    await expect(decryptBackup('{"hello":1}', 'x')).rejects.toThrow('não é um backup');
    await expect(encryptSnapshot(await buildSnapshot(db, async () => null), '123', rnd)).rejects.toThrow('pelo menos');
  });

  it('keeps existing data when a restore fails midway', async () => {
    const target = await source();
    const snap = await buildSnapshot(await source(), async () => null);
    snap.tables.reservations[0].customer_id = 'nao-existe';
    await expect(restoreSnapshot(target, snap, async () => undefined)).rejects.toThrow();
    expect(await listCustomers(target)).toHaveLength(1);
    expect((await financeSummary(target, '2026-11-27', '2026-11-27')).receivedCents).toBe(4000);
  });
});
