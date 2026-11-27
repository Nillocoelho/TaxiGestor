import { newId, nowISO } from '@/domain/ids';
import { isValidISODate } from '@/domain/dates';
import { averageConsumption, type ConsumptionResult } from '@/domain/fuel';
import type { PaymentMethod } from '@/domain/money';
import { MAINTENANCE_CATEGORY_LABEL, type FuelRecord, type MaintenanceCategory, type MaintenanceRecord, type MileageRecord } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelizeAll, opt } from '../rows';
import { addEntry } from './finance';
import { bumpOdometer, getVehicle } from './vehicles';

// ---- Fuel ----------------------------------------------------------------------

export interface FuelInput {
  vehicleId: string;
  date: string;
  totalCents: number;
  liters: number | null;
  odometerKm: number | null;
  station?: string | null;
  fuelType?: string | null;
  fullTank: boolean;
  paymentMethod?: PaymentMethod | null;
  notes?: string | null;
}

/** Saves a fill-up and its fuel expense together. */
export async function addFuel(db: Db, f: FuelInput): Promise<string> {
  if (!isValidISODate(f.date)) throw new DomainError('Data inválida');
  if (!Number.isInteger(f.totalCents) || f.totalCents <= 0) throw new DomainError('Informe o valor pago');
  if (f.liters != null && f.liters <= 0) throw new DomainError('Quantidade de litros inválida');
  const v = await getVehicle(db, f.vehicleId);
  if (!v) throw new DomainError('Veículo não encontrado');
  if (f.odometerKm != null && f.odometerKm < v.initialKm) throw new DomainError('O hodômetro é menor que a quilometragem inicial do carro');
  return db.transaction(async () => {
    const id = newId();
    await db.run(
      `INSERT INTO fuel_records (id, vehicle_id, date, total_cents, liters, price_per_liter_cents, odometer_km, station, fuel_type, full_tank, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, f.vehicleId, f.date, f.totalCents, f.liters, f.liters ? Math.round(f.totalCents / f.liters) : null, f.odometerKm,
        opt(f.station), f.fuelType ?? v.fuelType, f.fullTank ? 1 : 0, opt(f.notes), nowISO(),
      ],
    );
    await addEntry(
      db,
      {
        kind: 'despesa', category: 'combustivel', description: f.liters ? `Abastecimento · ${f.liters.toLocaleString('pt-BR')} L` : 'Abastecimento',
        amountCents: f.totalCents, date: f.date, paymentMethod: f.paymentMethod ?? null, vehicleId: f.vehicleId,
      },
      { type: 'fuel', id },
    );
    if (f.odometerKm != null) await bumpOdometer(db, f.vehicleId, f.odometerKm);
    return id;
  });
}

export async function deleteFuel(db: Db, id: string): Promise<void> {
  await db.transaction(async () => {
    await db.run("UPDATE financial_transactions SET status = 'estornado', reversed_at = ?, updated_at = ? WHERE source_type = 'fuel' AND source_id = ?", [
      nowISO(), nowISO(), id,
    ]);
    await db.run('DELETE FROM fuel_records WHERE id = ?', [id]);
  });
}

export async function listFuel(db: Db, vehicleId: string): Promise<FuelRecord[]> {
  return camelizeAll<FuelRecord>(await db.all('SELECT * FROM fuel_records WHERE vehicle_id = ? ORDER BY date DESC, created_at DESC', [vehicleId]), ['fullTank']);
}

export async function vehicleConsumption(db: Db, vehicleId: string): Promise<ConsumptionResult> {
  const rows = await listFuel(db, vehicleId);
  return averageConsumption(
    rows.filter((r) => r.odometerKm != null && r.liters != null).map((r) => ({ odometerKm: r.odometerKm!, liters: r.liters!, fullTank: r.fullTank })),
  );
}

// ---- Maintenance ----------------------------------------------------------------

export interface MaintenanceInput {
  vehicleId: string;
  date: string;
  odometerKm: number | null;
  category: MaintenanceCategory;
  description?: string | null;
  costCents: number;
  shop?: string | null;
  nextDate?: string | null;
  nextKm?: number | null;
  paymentMethod?: PaymentMethod | null;
  notes?: string | null;
}

const MAINT_TO_EXPENSE: Partial<Record<MaintenanceCategory, string>> = { troca_oleo: 'troca_oleo', pneus: 'pneus' };

export async function addMaintenance(db: Db, m: MaintenanceInput): Promise<string> {
  if (!isValidISODate(m.date)) throw new DomainError('Data inválida');
  if (m.nextDate && !isValidISODate(m.nextDate)) throw new DomainError('Data da próxima manutenção inválida');
  if (!Number.isInteger(m.costCents) || m.costCents < 0) throw new DomainError('Valor inválido');
  return db.transaction(async () => {
    const id = newId();
    await db.run(
      `INSERT INTO maintenance_records (id, vehicle_id, date, odometer_km, category, description, cost_cents, shop, next_date, next_km, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, m.vehicleId, m.date, m.odometerKm, m.category, opt(m.description), m.costCents, opt(m.shop), m.nextDate ?? null, m.nextKm ?? null, opt(m.notes), nowISO()],
    );
    if (m.costCents > 0) {
      await addEntry(
        db,
        {
          kind: 'despesa', category: MAINT_TO_EXPENSE[m.category] ?? 'manutencao',
          description: `${MAINTENANCE_CATEGORY_LABEL[m.category]}${m.shop ? ` · ${m.shop}` : ''}`,
          amountCents: m.costCents, date: m.date, paymentMethod: m.paymentMethod ?? null, vehicleId: m.vehicleId,
        },
        { type: 'maintenance', id },
      );
    }
    if (m.odometerKm != null) await bumpOdometer(db, m.vehicleId, m.odometerKm);
    return id;
  });
}

export async function deleteMaintenance(db: Db, id: string): Promise<void> {
  await db.transaction(async () => {
    await db.run(
      "UPDATE financial_transactions SET status = 'estornado', reversed_at = ?, updated_at = ? WHERE source_type = 'maintenance' AND source_id = ?",
      [nowISO(), nowISO(), id],
    );
    await db.run('DELETE FROM maintenance_records WHERE id = ?', [id]);
  });
}

export async function listMaintenance(db: Db, vehicleId: string): Promise<MaintenanceRecord[]> {
  return camelizeAll<MaintenanceRecord>(await db.all('SELECT * FROM maintenance_records WHERE vehicle_id = ? ORDER BY date DESC, created_at DESC', [vehicleId]));
}

export interface UpcomingMaintenance {
  record: MaintenanceRecord;
  kmLeft: number | null;
  daysLeft: number | null;
  overdue: boolean;
}

/** Latest scheduled "next" for each category that has not been superseded by a newer record. */
export async function upcomingMaintenance(db: Db, vehicleId: string, currentKm: number, today: string): Promise<UpcomingMaintenance[]> {
  const rows = await listMaintenance(db, vehicleId);
  const latest = new Map<string, MaintenanceRecord>();
  for (const r of rows) if (!latest.has(r.category)) latest.set(r.category, r);
  const out: UpcomingMaintenance[] = [];
  for (const r of latest.values()) {
    if (!r.nextDate && r.nextKm == null) continue;
    const kmLeft = r.nextKm != null ? r.nextKm - currentKm : null;
    const daysLeft = r.nextDate ? Math.round((Date.parse(r.nextDate) - Date.parse(today)) / 86_400_000) : null;
    out.push({ record: r, kmLeft, daysLeft, overdue: (kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft < 0) });
  }
  return out.sort((a, b) => urgency(a) - urgency(b));
}

const urgency = (u: UpcomingMaintenance) => Math.min(u.kmLeft != null ? u.kmLeft / 50 : Infinity, u.daysLeft ?? Infinity);

// ---- Mileage --------------------------------------------------------------------

export async function addManualMileage(
  db: Db,
  m: { vehicleId: string; date: string; startKm?: number | null; endKm?: number | null; distanceKm?: number | null; notes?: string | null },
): Promise<string> {
  if (!isValidISODate(m.date)) throw new DomainError('Data inválida');
  let distance = m.distanceKm ?? null;
  const source = m.startKm != null && m.endKm != null ? 'hodometro' : 'manual';
  if (source === 'hodometro') {
    if (m.endKm! < m.startKm!) throw new DomainError('O hodômetro final é menor que o inicial');
    distance = m.endKm! - m.startKm!;
  }
  if (distance == null || distance < 0 || !Number.isFinite(distance)) throw new DomainError('Informe os quilômetros rodados');
  const id = newId();
  await db.transaction(async () => {
    await db.run(
      `INSERT INTO mileage_records (id, vehicle_id, trip_id, date, source, start_km, end_km, distance_km, notes, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      [id, m.vehicleId, m.date, source, m.startKm ?? null, m.endKm ?? null, distance, opt(m.notes), nowISO()],
    );
    if (m.endKm != null) await bumpOdometer(db, m.vehicleId, m.endKm);
  });
  return id;
}

export async function listMileage(db: Db, vehicleId: string, from: string, to: string): Promise<MileageRecord[]> {
  return camelizeAll<MileageRecord>(
    await db.all('SELECT * FROM mileage_records WHERE vehicle_id = ? AND date BETWEEN ? AND ? ORDER BY date DESC, created_at DESC', [vehicleId, from, to]),
  );
}

// ---- Electric charging (electric and plug-in hybrid cars) ---------------------------

export interface ChargeRecord {
  id: string;
  vehicleId: string;
  date: string;
  kwh: number;
  totalCents: number;
  odometerKm: number | null;
  notes: string | null;
}

export interface ChargeInput {
  vehicleId: string;
  date: string;
  kwh: number;
  totalCents: number;
  odometerKm: number | null;
  paymentMethod?: PaymentMethod | null;
  notes?: string | null;
}

/** Saves a recharge and its expense ("Recarga elétrica") together. A free charge (R$ 0) has no expense. */
export async function addCharge(db: Db, c: ChargeInput): Promise<string> {
  if (!isValidISODate(c.date)) throw new DomainError('Data inválida');
  if (!(c.kwh > 0)) throw new DomainError('Informe quantos kWh foram carregados');
  if (!Number.isInteger(c.totalCents) || c.totalCents < 0) throw new DomainError('Valor inválido');
  const v = await getVehicle(db, c.vehicleId);
  if (!v) throw new DomainError('Veículo não encontrado');
  if (c.odometerKm != null && c.odometerKm < v.initialKm) throw new DomainError('O hodômetro é menor que a quilometragem inicial do carro');
  return db.transaction(async () => {
    const id = newId();
    await db.run(
      `INSERT INTO energy_charge_records (id, vehicle_id, date, kwh, total_cents, odometer_km, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, c.vehicleId, c.date, c.kwh, c.totalCents, c.odometerKm, opt(c.notes), nowISO()],
    );
    if (c.totalCents > 0) {
      await addEntry(
        db,
        {
          kind: 'despesa', category: 'energia', description: `Recarga · ${c.kwh.toLocaleString('pt-BR')} kWh`, amountCents: c.totalCents,
          date: c.date, paymentMethod: c.paymentMethod ?? null, vehicleId: c.vehicleId,
        },
        { type: 'charge', id },
      );
    }
    if (c.odometerKm != null) await bumpOdometer(db, c.vehicleId, c.odometerKm);
    return id;
  });
}

export async function deleteCharge(db: Db, id: string): Promise<void> {
  await db.transaction(async () => {
    await db.run(
      "UPDATE financial_transactions SET status = 'estornado', reversed_at = ?, updated_at = ? WHERE source_type = 'charge' AND source_id = ?",
      [nowISO(), nowISO(), id],
    );
    await db.run('DELETE FROM energy_charge_records WHERE id = ?', [id]);
  });
}

export async function listCharges(db: Db, vehicleId: string): Promise<ChargeRecord[]> {
  return camelizeAll<ChargeRecord>(await db.all('SELECT * FROM energy_charge_records WHERE vehicle_id = ? ORDER BY date DESC, created_at DESC', [vehicleId]));
}

/**
 * km per kWh between the first and last charge that have an odometer reading.
 * The energy of the first charge is not counted (it was used before that reading).
 * For plug-in hybrids this mixes with fuel use, so the screen labels it as an estimate.
 */
export function energyEfficiency(charges: Pick<ChargeRecord, 'odometerKm' | 'kwh'>[]): { kmPerKwh: number | null; km: number; kwh: number } {
  const withKm = charges.filter((c) => c.odometerKm != null).sort((a, b) => a.odometerKm! - b.odometerKm!);
  if (withKm.length < 2) return { kmPerKwh: null, km: 0, kwh: 0 };
  const km = withKm[withKm.length - 1].odometerKm! - withKm[0].odometerKm!;
  const kwh = withKm.slice(1).reduce((s, c) => s + c.kwh, 0);
  return { kmPerKwh: km > 0 && kwh > 0 ? km / kwh : null, km, kwh };
}
