import { newId, nowISO } from '@/domain/ids';
import { fold, matchNames } from '@/domain/voice/text';
import type { Customer } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelize, camelizeAll, opt } from '../rows';

export interface CustomerInput {
  name: string;
  nickname?: string | null;
  phone?: string | null;
  address?: string | null;
  notes?: string | null;
}

const BOOLS = ['archived'];

export async function listCustomers(db: Db, opts: { search?: string; includeArchived?: boolean } = {}): Promise<Customer[]> {
  const rows = camelizeAll<Customer>(
    await db.all(`SELECT * FROM customers ${opts.includeArchived ? '' : 'WHERE archived = 0'} ORDER BY name COLLATE NOCASE`),
    BOOLS,
  );
  const q = opts.search ? fold(opts.search.trim()) : '';
  if (!q) return rows;
  const digits = q.replace(/\D/g, '');
  return rows.filter(
    (c) =>
      fold(c.name).includes(q) ||
      (c.nickname && fold(c.nickname).includes(q)) ||
      (digits.length >= 3 && c.phone?.replace(/\D/g, '').includes(digits)),
  );
}

export async function getCustomer(db: Db, id: string): Promise<Customer | null> {
  const r = await db.get<Record<string, unknown>>('SELECT * FROM customers WHERE id = ?', [id]);
  return r ? camelize<Customer>(r, BOOLS) : null;
}

/** Possible duplicates by similar name or the same phone number. */
export async function findDuplicates(db: Db, input: CustomerInput, excludeId?: string): Promise<Customer[]> {
  const all = (await listCustomers(db, { includeArchived: true })).filter((c) => c.id !== excludeId);
  const phone = input.phone?.replace(/\D/g, '') ?? '';
  const byPhone = phone.length >= 8 ? all.filter((c) => c.phone?.replace(/\D/g, '').endsWith(phone.slice(-8))) : [];
  const byName = matchNames(input.name, all)
    .filter((m) => m.score >= 0.9)
    .map((m) => m.candidate);
  return [...new Map([...byPhone, ...byName].map((c) => [c.id, c])).values()];
}

export async function createCustomer(db: Db, input: CustomerInput): Promise<string> {
  const name = opt(input.name);
  if (!name) throw new DomainError('Informe o nome do cliente');
  const id = newId();
  const now = nowISO();
  await db.run(
    `INSERT INTO customers (id, name, nickname, phone, address, notes, archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [id, name, opt(input.nickname), opt(input.phone), opt(input.address), opt(input.notes), now, now],
  );
  return id;
}

export async function updateCustomer(db: Db, id: string, input: CustomerInput): Promise<void> {
  const name = opt(input.name);
  if (!name) throw new DomainError('Informe o nome do cliente');
  await db.run(`UPDATE customers SET name = ?, nickname = ?, phone = ?, address = ?, notes = ?, updated_at = ? WHERE id = ?`, [
    name, opt(input.nickname), opt(input.phone), opt(input.address), opt(input.notes), nowISO(), id,
  ]);
}

export async function setCustomerArchived(db: Db, id: string, archived: boolean): Promise<void> {
  await db.run('UPDATE customers SET archived = ?, updated_at = ? WHERE id = ?', [archived ? 1 : 0, nowISO(), id]);
}

/** Removes personal data but keeps the record so past payments stay consistent. */
export async function anonymizeCustomer(db: Db, id: string): Promise<void> {
  await db.run(
    `UPDATE customers SET name = 'Cliente removido', nickname = NULL, phone = NULL, address = NULL, notes = NULL, lat = NULL, lng = NULL,
       archived = 1, updated_at = ? WHERE id = ?`,
    [nowISO(), id],
  );
  await db.run('DELETE FROM customer_addresses WHERE customer_id = ?', [id]);
}

export interface CustomerStats {
  trips: number;
  lastTripDate: string | null;
  paidCents: number;
  pendingCents: number;
}

export async function customerStats(db: Db, id: string): Promise<CustomerStats> {
  const r = await db.get<{ trips: number; last: string | null; due: number | null; paid: number | null }>(
    `SELECT COUNT(*) AS trips, MAX(t.date) AS last, SUM(r.fare_cents) AS due,
            SUM((SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'ativo')) AS paid
       FROM reservations r JOIN trips t ON t.id = r.trip_id
      WHERE r.customer_id = ? AND r.status <> 'cancelado' AND t.status <> 'cancelada'`,
    [id],
  );
  const paid = r?.paid ?? 0;
  return { trips: r?.trips ?? 0, lastTripDate: r?.last ?? null, paidCents: paid, pendingCents: Math.max(0, (r?.due ?? 0) - paid) };
}

/** Addresses this customer has used before, most recent first, for quick re-use. */
export async function customerAddresses(db: Db, id: string): Promise<string[]> {
  const rows = await db.all<{ a: string }>(
    `SELECT a FROM (
       SELECT address AS a, created_at AS d FROM customers WHERE id = ? AND address IS NOT NULL
       UNION ALL SELECT address, created_at FROM customer_addresses WHERE customer_id = ?
       UNION ALL SELECT pickup_address, created_at FROM reservations WHERE customer_id = ? AND pickup_address IS NOT NULL
       UNION ALL SELECT dropoff_address, created_at FROM reservations WHERE customer_id = ? AND dropoff_address IS NOT NULL
     ) GROUP BY a ORDER BY MAX(d) DESC LIMIT 8`,
    [id, id, id, id],
  );
  return rows.map((r) => r.a);
}
