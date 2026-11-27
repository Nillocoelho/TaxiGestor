import { newId, nowISO } from '@/domain/ids';
import { todayISO } from '@/domain/dates';
import {
  checkReplacementCompatibility,
  normalizePlate,
  seatsFor,
  type ReplacementIssue,
  type SeatKey,
  type VehicleDraft,
} from '@/domain/vehicles';
import type { Vehicle, VehicleSnapshot } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelize, camelizeAll, opt } from '../rows';

export function snapshotOf(v: Vehicle): VehicleSnapshot {
  return { brand: v.brand, model: v.model, nickname: v.nickname, colorHex: v.colorHex, bodyType: v.bodyType, plate: v.plate };
}

export function vehicleTitle(v: Pick<Vehicle, 'brand' | 'model' | 'nickname'>): string {
  return v.nickname ? `${v.nickname} · ${v.model}` : `${v.brand} ${v.model}`;
}

export async function getActiveVehicle(db: Db): Promise<Vehicle | null> {
  const r = await db.get<Record<string, unknown>>("SELECT * FROM vehicles WHERE status = 'ativo'");
  return r ? camelize<Vehicle>(r) : null;
}

export async function getVehicle(db: Db, id: string): Promise<Vehicle | null> {
  const r = await db.get<Record<string, unknown>>('SELECT * FROM vehicles WHERE id = ?', [id]);
  return r ? camelize<Vehicle>(r) : null;
}

export async function listVehicles(db: Db): Promise<Vehicle[]> {
  return camelizeAll<Vehicle>(await db.all("SELECT * FROM vehicles ORDER BY status = 'ativo' DESC, started_at DESC"));
}

function validateDraft(d: VehicleDraft) {
  if (!opt(d.brand) || !opt(d.model)) throw new DomainError('Informe a marca e o modelo');
  if (d.year != null && (d.year < 1950 || d.year > new Date().getFullYear() + 1)) throw new DomainError('Ano inválido');
  if (d.initialKm < 0) throw new DomainError('Quilometragem inválida');
  if (d.tankLiters != null && d.tankLiters <= 0) throw new DomainError('Capacidade do tanque inválida');
}

async function insertVehicle(db: Db, d: VehicleDraft, status: 'ativo' | 'arquivado'): Promise<string> {
  validateDraft(d);
  const id = newId();
  const now = nowISO();
  await db.run(
    `INSERT INTO vehicles (id, brand, model, version, year, color_name, color_hex, plate, nickname, body_type, powertrain,
      fuel_type, tank_liters, seat_layout, initial_km, current_km, started_at, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, d.brand.trim(), d.model.trim(), opt(d.version), d.year, opt(d.colorName), d.colorHex,
      d.plate ? normalizePlate(d.plate) : null, opt(d.nickname), d.bodyType, d.powertrain, d.fuelType, d.tankLiters,
      d.seatLayout, Math.round(d.initialKm), Math.round(d.initialKm), d.startedAt, status, now, now,
    ],
  );
  return id;
}

/** Registers the first vehicle (onboarding). Fails if there is already an active one. */
export async function createFirstVehicle(db: Db, d: VehicleDraft): Promise<string> {
  if (await getActiveVehicle(db)) throw new DomainError('Já existe um veículo ativo. Use "Substituir veículo".');
  return insertVehicle(db, d, 'ativo');
}

/** Seats occupied (reservations or blocks) on trips that have not happened yet. */
async function futureSeatUses(db: Db, vehicleId: string) {
  return db.all<{ trip_id: string; date: string; departure_time: string; destination: string; seat_key: SeatKey }>(
    `SELECT t.id AS trip_id, t.date, t.departure_time, t.destination, r.seat_key
       FROM trips t JOIN reservations r ON r.trip_id = t.id AND r.status <> 'cancelado'
      WHERE t.vehicle_id = ? AND t.status = 'agendada'
     UNION ALL
     SELECT t.id, t.date, t.departure_time, t.destination, s.seat_key
       FROM trips t JOIN trip_seats s ON s.trip_id = t.id AND s.blocked = 1
      WHERE t.vehicle_id = ? AND t.status = 'agendada'`,
    [vehicleId, vehicleId],
  );
}

const tripLabel = (r: { date: string; departure_time: string; destination: string }) =>
  `${r.date.split('-').reverse().slice(0, 2).join('/')} ${r.departure_time} → ${r.destination}`;

export async function updateVehicle(db: Db, id: string, d: VehicleDraft): Promise<void> {
  validateDraft(d);
  const current = await getVehicle(db, id);
  if (!current) throw new DomainError('Veículo não encontrado');
  await db.transaction(async () => {
    if (current.status === 'ativo' && d.seatLayout !== current.seatLayout) {
      const uses = (await futureSeatUses(db, id)).map((u) => ({ tripId: u.trip_id, tripLabel: tripLabel(u), seatKey: u.seat_key }));
      const issues = checkReplacementCompatibility(uses, d.seatLayout);
      if (issues.length) throw new DomainError(`Não dá para mudar os bancos: ${issues[0].tripLabel} — ${issues[0].reason}`);
    }
    await db.run(
      `UPDATE vehicles SET brand = ?, model = ?, version = ?, year = ?, color_name = ?, color_hex = ?, plate = ?, nickname = ?,
        body_type = ?, powertrain = ?, fuel_type = ?, tank_liters = ?, seat_layout = ?, initial_km = ?,
        current_km = MAX(current_km, ?), started_at = ?, updated_at = ? WHERE id = ?`,
      [
        d.brand.trim(), d.model.trim(), opt(d.version), d.year, opt(d.colorName), d.colorHex,
        d.plate ? normalizePlate(d.plate) : null, opt(d.nickname), d.bodyType, d.powertrain, d.fuelType, d.tankLiters,
        d.seatLayout, Math.round(d.initialKm), Math.round(d.initialKm), d.startedAt, nowISO(), id,
      ],
    );
    const updated = (await getVehicle(db, id))!;
    // Upcoming trips follow the car's look; finished trips keep their historic snapshot.
    await db.run(`UPDATE trips SET vehicle_snapshot = ?, seat_layout = ?, updated_at = ? WHERE vehicle_id = ? AND status = 'agendada'`, [
      JSON.stringify(snapshotOf(updated)), updated.seatLayout, nowISO(), id,
    ]);
  });
}

export async function setVehiclePhoto(db: Db, id: string, uri: string | null): Promise<void> {
  await db.run('UPDATE vehicles SET photo_uri = ?, updated_at = ? WHERE id = ?', [uri, nowISO(), id]);
}

export async function bumpOdometer(db: Db, vehicleId: string, km: number): Promise<void> {
  await db.run('UPDATE vehicles SET current_km = MAX(current_km, ?), updated_at = ? WHERE id = ?', [Math.round(km), nowISO(), vehicleId]);
}

export interface ReplacementPlan {
  blockers: string[];
  issues: ReplacementIssue[];
  futureTrips: number;
}

export async function planReplacement(db: Db, newLayout: VehicleDraft['seatLayout']): Promise<ReplacementPlan> {
  const active = await getActiveVehicle(db);
  if (!active) return { blockers: ['Nenhum veículo ativo'], issues: [], futureTrips: 0 };
  const blockers: string[] = [];
  if (await db.get("SELECT 1 FROM trips WHERE status = 'em_andamento'")) blockers.push('Há uma viagem em andamento. Finalize-a antes de trocar de carro.');
  if (await db.get("SELECT 1 FROM gps_sessions WHERE status IN ('ativa','pausada')")) blockers.push('O GPS está registrando uma sessão. Encerre-a antes de trocar de carro.');
  const uses = (await futureSeatUses(db, active.id)).map((u) => ({ tripId: u.trip_id, tripLabel: tripLabel(u), seatKey: u.seat_key }));
  const future = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM trips WHERE vehicle_id = ? AND status = 'agendada'", [active.id]);
  return { blockers, issues: checkReplacementCompatibility(uses, newLayout), futureTrips: future?.n ?? 0 };
}

/**
 * Archives the active vehicle and activates a new one in a single transaction.
 * Future trips move to the new car; history (finished trips, fuel, maintenance, money) stays with the old one.
 * Refuses when anything is running or when a future trip would not fit.
 */
export async function replaceVehicle(
  db: Db,
  input: { endDate: string; finalKm: number; newVehicle: VehicleDraft },
): Promise<{ newVehicleId: string; movedTrips: number }> {
  return db.transaction(async () => {
    const old = await getActiveVehicle(db);
    if (!old) throw new DomainError('Nenhum veículo ativo para substituir');
    if (input.finalKm < old.initialKm) throw new DomainError('A quilometragem final não pode ser menor que a inicial');
    const plan = await planReplacement(db, input.newVehicle.seatLayout);
    if (plan.blockers.length) throw new DomainError(plan.blockers[0]);
    if (plan.issues.length) throw new DomainError(`Reorganize antes: ${plan.issues[0].tripLabel} — ${plan.issues[0].reason}`);

    await db.run(`UPDATE vehicles SET status = 'arquivado', ended_at = ?, final_km = ?, current_km = MAX(current_km, ?), updated_at = ? WHERE id = ?`, [
      input.endDate, Math.round(input.finalKm), Math.round(input.finalKm), nowISO(), old.id,
    ]);
    const newId_ = await insertVehicle(db, { ...input.newVehicle, startedAt: input.newVehicle.startedAt || input.endDate }, 'ativo');
    const fresh = (await getVehicle(db, newId_))!;
    const moved = await db.run(
      `UPDATE trips SET vehicle_id = ?, vehicle_snapshot = ?, seat_layout = ?, updated_at = ? WHERE vehicle_id = ? AND status = 'agendada'`,
      [newId_, JSON.stringify(snapshotOf(fresh)), fresh.seatLayout, nowISO(), old.id],
    );
    await db.run(
      `INSERT INTO vehicle_replacements (id, old_vehicle_id, new_vehicle_id, replaced_at, final_km, moved_trips, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId(), old.id, newId_, input.endDate, Math.round(input.finalKm), moved.changes, nowISO()],
    );
    return { newVehicleId: newId_, movedTrips: moved.changes };
  });
}

/** A vehicle with history can never be deleted, only archived. */
export async function deleteVehicle(db: Db, id: string): Promise<void> {
  const used = await db.get(
    `SELECT 1 FROM trips WHERE vehicle_id = ? UNION SELECT 1 FROM fuel_records WHERE vehicle_id = ?
     UNION SELECT 1 FROM maintenance_records WHERE vehicle_id = ? UNION SELECT 1 FROM mileage_records WHERE vehicle_id = ? LIMIT 1`,
    [id, id, id, id],
  );
  if (used) throw new DomainError('Este veículo tem histórico e não pode ser apagado');
  const v = await getVehicle(db, id);
  if (v?.status === 'ativo') throw new DomainError('O veículo ativo não pode ser apagado');
  await db.run('DELETE FROM vehicles WHERE id = ?', [id]);
}

export interface VehicleStats {
  kmDriven: number;
  fuelCents: number;
  fuelLiters: number;
  maintenanceCents: number;
  otherExpensesCents: number;
  revenueCents: number;
  balanceCents: number;
  trips: number;
  passengers: number;
  deliveries: number;
  months: number;
}

export async function vehicleStats(db: Db, v: Vehicle): Promise<VehicleStats> {
  const fin = await db.get<{ rec: number | null; fuel: number | null; maint: number | null; other: number | null }>(
    `SELECT
       SUM(CASE WHEN kind = 'receita' THEN amount_cents END) AS rec,
       SUM(CASE WHEN kind = 'despesa' AND category IN ('combustivel','energia') THEN amount_cents END) AS fuel,
       SUM(CASE WHEN kind = 'despesa' AND category IN ('manutencao','troca_oleo','pneus') THEN amount_cents END) AS maint,
       SUM(CASE WHEN kind = 'despesa' AND category NOT IN ('combustivel','energia','manutencao','troca_oleo','pneus') THEN amount_cents END) AS other
     FROM financial_transactions WHERE vehicle_id = ? AND status = 'ativo'`,
    [v.id],
  );
  const trips = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM trips WHERE vehicle_id = ? AND status = 'concluida'", [v.id]);
  const pax = await db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM reservations r JOIN trips t ON t.id = r.trip_id
      WHERE t.vehicle_id = ? AND t.status = 'concluida' AND r.status IN ('embarcado','desembarcado')`,
    [v.id],
  );
  const dels = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM deliveries WHERE vehicle_id = ? AND status = 'entregue'", [v.id]);
  const liters = await db.get<{ l: number | null }>('SELECT SUM(liters) AS l FROM fuel_records WHERE vehicle_id = ?', [v.id]);
  const endKm = v.finalKm ?? v.currentKm;
  const end = v.endedAt ?? todayISO();
  const [y1, m1] = v.startedAt.split('-').map(Number);
  const [y2, m2] = end.split('-').map(Number);
  const revenue = fin?.rec ?? 0;
  const expenses = (fin?.fuel ?? 0) + (fin?.maint ?? 0) + (fin?.other ?? 0);
  return {
    kmDriven: Math.max(0, endKm - v.initialKm),
    fuelCents: fin?.fuel ?? 0,
    fuelLiters: liters?.l ?? 0,
    maintenanceCents: fin?.maint ?? 0,
    otherExpensesCents: fin?.other ?? 0,
    revenueCents: revenue,
    balanceCents: revenue - expenses,
    trips: trips?.n ?? 0,
    passengers: pax?.n ?? 0,
    deliveries: dels?.n ?? 0,
    months: Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1),
  };
}

export function seatKeysOf(v: Pick<Vehicle, 'seatLayout'>): readonly SeatKey[] {
  return seatsFor(v.seatLayout);
}
