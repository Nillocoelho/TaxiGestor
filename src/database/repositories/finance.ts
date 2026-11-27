import { newId, nowISO } from '@/domain/ids';
import { addDays, isValidISODate, todayISO } from '@/domain/dates';
import type { PaymentMethod } from '@/domain/money';
import type { FinancialTransaction } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelizeAll, opt } from '../rows';
import { getActiveVehicle } from './vehicles';

export const INCOME_CATEGORIES = ['passagem', 'frete', 'outras_receitas'] as const;
export const INCOME_CATEGORY_LABEL: Record<string, string> = {
  passagem: 'Passagens',
  frete: 'Fretes',
  outras_receitas: 'Outras receitas',
};

// ---- Payments ---------------------------------------------------------------

export interface PaymentInput {
  reservationId?: string;
  deliveryId?: string;
  amountCents: number;
  method: PaymentMethod;
  date?: string;
  /** Same key twice = same payment. Screens generate one key per payment form. */
  idempotencyKey: string;
}

/**
 * Records a payment and its income entry in one transaction.
 * Repeating the same idempotency key returns the original payment instead of charging twice.
 */
export async function registerPayment(db: Db, input: PaymentInput): Promise<string> {
  if ((input.reservationId == null) === (input.deliveryId == null)) throw new Error('Informe a reserva ou o frete');
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new DomainError('Informe um valor maior que zero');
  const date = input.date ?? todayISO();
  if (!isValidISODate(date)) throw new DomainError('Data inválida');

  return db.transaction(async () => {
    const dup = await db.get<{ id: string }>('SELECT id FROM payments WHERE idempotency_key = ?', [input.idempotencyKey]);
    if (dup) return dup.id;

    let due: number;
    let paid: number;
    let tripId: string | null = null;
    let vehicleId: string | null = null;
    let description: string;
    if (input.reservationId) {
      const r = await db.get<{ fare_cents: number; status: string; trip_id: string; vehicle_id: string; name: string }>(
        `SELECT r.fare_cents, r.status, r.trip_id, t.vehicle_id, c.name FROM reservations r
           JOIN trips t ON t.id = r.trip_id JOIN customers c ON c.id = r.customer_id WHERE r.id = ?`,
        [input.reservationId],
      );
      if (!r) throw new DomainError('Reserva não encontrada');
      if (r.status === 'cancelado') throw new DomainError('Esta reserva foi cancelada');
      due = r.fare_cents;
      tripId = r.trip_id;
      vehicleId = r.vehicle_id;
      description = `Passagem · ${r.name}`;
      paid = (await sumPaid(db, 'reservation_id', input.reservationId)) ?? 0;
    } else {
      const d = await db.get<{ price_cents: number; status: string; trip_id: string | null; vehicle_id: string | null; description: string }>(
        'SELECT price_cents, status, trip_id, vehicle_id, description FROM deliveries WHERE id = ?',
        [input.deliveryId!],
      );
      if (!d) throw new DomainError('Frete não encontrado');
      if (d.status === 'cancelado') throw new DomainError('Este frete foi cancelado');
      due = d.price_cents;
      tripId = d.trip_id;
      vehicleId = d.vehicle_id ?? (await getActiveVehicle(db))?.id ?? null;
      description = `Frete · ${d.description}`;
      paid = (await sumPaid(db, 'delivery_id', input.deliveryId!)) ?? 0;
    }
    if (paid + input.amountCents > due) throw new DomainError(`Valor maior que o saldo em aberto (${((due - paid) / 100).toFixed(2).replace('.', ',')})`);

    const id = newId();
    const now = nowISO();
    await db.run(
      `INSERT INTO payments (id, reservation_id, delivery_id, amount_cents, method, paid_at, status, idempotency_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ativo', ?, ?)`,
      [id, input.reservationId ?? null, input.deliveryId ?? null, input.amountCents, input.method, date, input.idempotencyKey, now],
    );
    await db.run(
      `INSERT INTO financial_transactions (id, kind, category, description, amount_cents, date, payment_method, trip_id, vehicle_id, source_type, source_id, status, created_at, updated_at)
       VALUES (?, 'receita', ?, ?, ?, ?, ?, ?, ?, 'payment', ?, 'ativo', ?, ?)`,
      [newId(), input.reservationId ? 'passagem' : 'frete', description, input.amountCents, date, input.method, tripId, vehicleId, id, now, now],
    );
    return id;
  });
}

async function sumPaid(db: Db, col: 'reservation_id' | 'delivery_id', id: string) {
  const r = await db.get<{ s: number | null }>(`SELECT SUM(amount_cents) AS s FROM payments WHERE ${col} = ? AND status = 'ativo'`, [id]);
  return r?.s ?? 0;
}

/** Reverses a payment. Nothing is deleted: both the payment and its income entry are marked as reversed. */
export async function reversePayment(db: Db, paymentId: string): Promise<void> {
  await db.transaction(async () => {
    const p = await db.get<{ status: string }>('SELECT status FROM payments WHERE id = ?', [paymentId]);
    if (!p) throw new DomainError('Pagamento não encontrado');
    if (p.status === 'estornado') return;
    const now = nowISO();
    await db.run("UPDATE payments SET status = 'estornado' WHERE id = ?", [paymentId]);
    await db.run(
      "UPDATE financial_transactions SET status = 'estornado', reversed_at = ?, updated_at = ? WHERE source_type = 'payment' AND source_id = ?",
      [now, now, paymentId],
    );
  });
}

export async function listPayments(db: Db, ref: { reservationId?: string; deliveryId?: string }) {
  const col = ref.reservationId ? 'reservation_id' : 'delivery_id';
  return db.all<{ id: string; amount_cents: number; method: PaymentMethod; paid_at: string; status: string }>(
    `SELECT id, amount_cents, method, paid_at, status FROM payments WHERE ${col} = ? ORDER BY created_at`,
    [ref.reservationId ?? ref.deliveryId!],
  );
}

// ---- Manual entries -----------------------------------------------------------

export interface EntryInput {
  kind: 'receita' | 'despesa';
  category: string;
  description?: string | null;
  amountCents: number;
  date: string;
  paymentMethod?: PaymentMethod | null;
  notes?: string | null;
  tripId?: string | null;
  vehicleId?: string | null;
}

export async function addEntry(db: Db, e: EntryInput, source?: { type: string; id: string }): Promise<string> {
  if (!Number.isInteger(e.amountCents) || e.amountCents <= 0) throw new DomainError('Informe um valor maior que zero');
  if (!isValidISODate(e.date)) throw new DomainError('Data inválida');
  const id = newId();
  const now = nowISO();
  const vehicleId = e.vehicleId === undefined ? (await getActiveVehicle(db))?.id ?? null : e.vehicleId;
  await db.run(
    `INSERT INTO financial_transactions (id, kind, category, description, amount_cents, date, payment_method, notes, trip_id, vehicle_id, source_type, source_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', ?, ?)`,
    [
      id, e.kind, e.category, opt(e.description), e.amountCents, e.date, e.paymentMethod ?? null, opt(e.notes), e.tripId ?? null, vehicleId,
      source?.type ?? null, source?.id ?? null, now, now,
    ],
  );
  return id;
}

/** Reverses a manual entry. Automatic ones (payments, fuel, maintenance) are reversed from their own screens. */
export async function reverseEntry(db: Db, id: string): Promise<void> {
  const e = await db.get<{ source_type: string | null; status: string }>('SELECT source_type, status FROM financial_transactions WHERE id = ?', [id]);
  if (!e) throw new DomainError('Lançamento não encontrado');
  if (e.source_type === 'payment') throw new DomainError('Estorne pelo pagamento da reserva ou do frete');
  const now = nowISO();
  await db.run("UPDATE financial_transactions SET status = 'estornado', reversed_at = ?, updated_at = ? WHERE id = ?", [now, now, id]);
}

export async function listEntries(db: Db, from: string, to: string, opts: { includeReversed?: boolean; vehicleId?: string } = {}) {
  const params: string[] = [from, to];
  let where = 'date BETWEEN ? AND ?';
  if (!opts.includeReversed) where += " AND status = 'ativo'";
  if (opts.vehicleId) {
    where += ' AND vehicle_id = ?';
    params.push(opts.vehicleId);
  }
  return camelizeAll<FinancialTransaction>(await db.all(`SELECT * FROM financial_transactions WHERE ${where} ORDER BY date DESC, created_at DESC`, params));
}

// ---- Summaries ----------------------------------------------------------------

export interface FinanceSummary {
  receivedCents: number;
  passengerRevenueCents: number;
  deliveryRevenueCents: number;
  otherRevenueCents: number;
  expensesCents: number;
  /** Received minus recorded expenses. Not net profit. */
  operationalBalanceCents: number;
  expectedCents: number;
  pendingCents: number;
  expensesByCategory: { category: string; cents: number }[];
  tripsDone: number;
  passengers: number;
  km: number;
}

export async function financeSummary(db: Db, from: string, to: string, vehicleId?: string): Promise<FinanceSummary> {
  const vf = vehicleId ? ' AND vehicle_id = ?' : '';
  const vp = vehicleId ? [vehicleId] : [];
  const totals = await db.get<{ pas: number | null; fre: number | null; oth: number | null; exp: number | null }>(
    `SELECT SUM(CASE WHEN kind='receita' AND category='passagem' THEN amount_cents END) AS pas,
            SUM(CASE WHEN kind='receita' AND category='frete' THEN amount_cents END) AS fre,
            SUM(CASE WHEN kind='receita' AND category NOT IN ('passagem','frete') THEN amount_cents END) AS oth,
            SUM(CASE WHEN kind='despesa' THEN amount_cents END) AS exp
       FROM financial_transactions WHERE status = 'ativo' AND date BETWEEN ? AND ?${vf}`,
    [from, to, ...vp],
  );
  const byCat = await db.all<{ category: string; cents: number }>(
    `SELECT category, SUM(amount_cents) AS cents FROM financial_transactions
      WHERE status = 'ativo' AND kind = 'despesa' AND date BETWEEN ? AND ?${vf} GROUP BY category ORDER BY cents DESC`,
    [from, to, ...vp],
  );
  const tvf = vehicleId ? ' AND t.vehicle_id = ?' : '';
  const expected = await db.get<{ due: number | null; paid: number | null }>(
    `SELECT SUM(due) AS due, SUM(paid) AS paid FROM (
       SELECT r.fare_cents AS due, (SELECT COALESCE(SUM(amount_cents),0) FROM payments p WHERE p.reservation_id = r.id AND p.status='ativo') AS paid
         FROM reservations r JOIN trips t ON t.id = r.trip_id
        WHERE r.status <> 'cancelado' AND t.status <> 'cancelada' AND t.date BETWEEN ? AND ?${tvf}
       UNION ALL
       SELECT d.price_cents, (SELECT COALESCE(SUM(amount_cents),0) FROM payments p WHERE p.delivery_id = d.id AND p.status='ativo')
         FROM deliveries d WHERE d.status <> 'cancelado' AND d.date BETWEEN ? AND ?${vehicleId ? ' AND d.vehicle_id = ?' : ''}
     )`,
    [from, to, ...vp, from, to, ...vp],
  );
  const trips = await db.get<{ n: number; pax: number | null }>(
    `SELECT COUNT(*) AS n, SUM((SELECT COUNT(*) FROM reservations r WHERE r.trip_id = t.id AND r.status IN ('embarcado','desembarcado'))) AS pax
       FROM trips t WHERE t.status = 'concluida' AND t.date BETWEEN ? AND ?${tvf}`,
    [from, to, ...vp],
  );
  const km = await mileageTotal(db, from, to, vehicleId);
  const pas = totals?.pas ?? 0;
  const fre = totals?.fre ?? 0;
  const oth = totals?.oth ?? 0;
  const exp = totals?.exp ?? 0;
  return {
    receivedCents: pas + fre + oth,
    passengerRevenueCents: pas,
    deliveryRevenueCents: fre,
    otherRevenueCents: oth,
    expensesCents: exp,
    operationalBalanceCents: pas + fre + oth - exp,
    expectedCents: expected?.due ?? 0,
    pendingCents: Math.max(0, (expected?.due ?? 0) - (expected?.paid ?? 0)),
    expensesByCategory: byCat,
    tripsDone: trips?.n ?? 0,
    passengers: trips?.pax ?? 0,
    km,
  };
}

/**
 * Kilometres in a period. For each trip the odometer value wins over the GPS estimate,
 * so the same trip is never counted twice. Records without a trip are summed as they are.
 */
export async function mileageTotal(db: Db, from: string, to: string, vehicleId?: string): Promise<number> {
  const r = await db.get<{ km: number | null }>(
    `SELECT SUM(distance_km) AS km FROM mileage_records m
      WHERE date BETWEEN ? AND ?${vehicleId ? ' AND vehicle_id = ?' : ''}
        AND NOT (source = 'gps' AND trip_id IS NOT NULL AND EXISTS (
              SELECT 1 FROM mileage_records h WHERE h.trip_id = m.trip_id AND h.source = 'hodometro'))`,
    [from, to, ...(vehicleId ? [vehicleId] : [])],
  );
  return Math.round((r?.km ?? 0) * 10) / 10;
}

/** Received money per day for a chart, including days with zero. */
export async function dailyReceived(db: Db, from: string, to: string): Promise<{ date: string; cents: number }[]> {
  const rows = await db.all<{ date: string; cents: number }>(
    `SELECT date, SUM(amount_cents) AS cents FROM financial_transactions
      WHERE status = 'ativo' AND kind = 'receita' AND date BETWEEN ? AND ? GROUP BY date`,
    [from, to],
  );
  const map = new Map(rows.map((r) => [r.date, r.cents]));
  const out: { date: string; cents: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, cents: map.get(d) ?? 0 });
  return out;
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV with ";" separators and comma decimals, which Excel in pt-BR opens directly. */
export async function entriesCsv(db: Db, from: string, to: string): Promise<string> {
  const rows = await listEntries(db, from, to, { includeReversed: true });
  const header = ['data', 'tipo', 'categoria', 'descricao', 'valor', 'forma_pagamento', 'situacao', 'origem'];
  const lines = rows
    .slice()
    .reverse()
    .map((r) =>
      [r.date, r.kind, r.category, r.description, (r.amountCents / 100).toFixed(2).replace('.', ','), r.paymentMethod, r.status, r.sourceType ?? 'manual']
        .map(csvCell)
        .join(';'),
    );
  return [header.join(';'), ...lines].join('\n');
}
