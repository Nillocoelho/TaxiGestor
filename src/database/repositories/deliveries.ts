import { newId, nowISO } from '@/domain/ids';
import { isValidISODate, isValidTime } from '@/domain/dates';
import type { PaymentMethod } from '@/domain/money';
import type { Delivery, DeliveryStatus } from '@/types/models';
import { DomainError, type Db } from '../db';
import { camelize, camelizeAll, opt } from '../rows';
import { addStop, getTrip } from './trips';
import { getActiveVehicle } from './vehicles';

export interface DeliveryInput {
  senderName: string;
  senderPhone?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  description: string;
  quantity: number;
  pickupAddress?: string | null;
  dropoffAddress: string;
  date: string;
  time?: string | null;
  priceCents: number;
  paymentMethod?: PaymentMethod | null;
  notes?: string | null;
  tripId?: string | null;
  photoUri?: string | null;
}

const SELECT = `SELECT d.*, (SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.delivery_id = d.id AND p.status = 'ativo') AS paid_cents FROM deliveries d`;

export async function getDelivery(db: Db, id: string): Promise<Delivery | null> {
  const r = await db.get<Record<string, unknown>>(`${SELECT} WHERE d.id = ?`, [id]);
  return r ? camelize<Delivery>(r) : null;
}

export async function listDeliveries(db: Db, opts: { status?: DeliveryStatus[]; from?: string; to?: string; tripId?: string } = {}): Promise<Delivery[]> {
  const where: string[] = [];
  const params: string[] = [];
  if (opts.status?.length) where.push(`d.status IN (${opts.status.map((s) => `'${s}'`).join(',')})`);
  if (opts.from) {
    where.push('d.date >= ?');
    params.push(opts.from);
  }
  if (opts.to) {
    where.push('d.date <= ?');
    params.push(opts.to);
  }
  if (opts.tripId) {
    where.push('d.trip_id = ?');
    params.push(opts.tripId);
  }
  return camelizeAll<Delivery>(
    await db.all(`${SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY d.date DESC, d.time DESC`, params),
  );
}

export const OPEN_DELIVERY_STATUSES: DeliveryStatus[] = ['agendado', 'aguardando_coleta', 'coletado', 'em_transporte'];

function validate(d: DeliveryInput) {
  if (!opt(d.senderName)) throw new DomainError('Informe quem enviou');
  if (!opt(d.description)) throw new DomainError('Descreva a encomenda');
  if (!opt(d.dropoffAddress)) throw new DomainError('Informe o endereço de entrega');
  if (!isValidISODate(d.date)) throw new DomainError('Data inválida');
  if (d.time && !isValidTime(d.time)) throw new DomainError('Horário inválido');
  if (!Number.isInteger(d.priceCents) || d.priceCents < 0) throw new DomainError('Valor inválido');
  if (!Number.isInteger(d.quantity) || d.quantity < 1) throw new DomainError('Quantidade inválida');
}

export async function createDelivery(db: Db, d: DeliveryInput): Promise<string> {
  validate(d);
  return db.transaction(async () => {
    const trip = d.tripId ? await getTrip(db, d.tripId) : null;
    if (d.tripId && (!trip || trip.status === 'cancelada' || trip.status === 'concluida')) throw new DomainError('A viagem escolhida não está aberta');
    const vehicleId = trip?.vehicleId ?? (await getActiveVehicle(db))?.id ?? null;
    const id = newId();
    const now = nowISO();
    await db.run(
      `INSERT INTO deliveries (id, sender_name, sender_phone, recipient_name, recipient_phone, description, quantity, photo_uri, pickup_address, dropoff_address,
         date, time, price_cents, payment_method, status, notes, trip_id, vehicle_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, d.senderName.trim(), opt(d.senderPhone), opt(d.recipientName), opt(d.recipientPhone), d.description.trim(), d.quantity, d.photoUri ?? null,
        opt(d.pickupAddress), d.dropoffAddress.trim(), d.date, opt(d.time), d.priceCents, d.paymentMethod ?? null,
        opt(d.pickupAddress) ? 'aguardando_coleta' : 'agendado', opt(d.notes), d.tripId ?? null, vehicleId, now, now,
      ],
    );
    if (trip) await addDeliveryStops(db, id, trip.id, d);
    return id;
  });
}

async function addDeliveryStops(db: Db, id: string, tripId: string, d: Pick<DeliveryInput, 'pickupAddress' | 'dropoffAddress'>) {
  if (opt(d.pickupAddress)) await addStop(db, { tripId, kind: 'coleta', address: d.pickupAddress!, deliveryId: id });
  await addStop(db, { tripId, kind: 'entrega', address: d.dropoffAddress, deliveryId: id });
}

export async function updateDelivery(db: Db, id: string, d: DeliveryInput): Promise<void> {
  validate(d);
  await db.transaction(async () => {
    const cur = await getDelivery(db, id);
    if (!cur) throw new DomainError('Frete não encontrado');
    if (cur.status === 'entregue' || cur.status === 'cancelado') throw new DomainError('Este frete já foi encerrado');
    if (d.priceCents < cur.paidCents) throw new DomainError('O valor não pode ser menor que o já pago');
    const trip = d.tripId ? await getTrip(db, d.tripId) : null;
    await db.run(
      `UPDATE deliveries SET sender_name = ?, sender_phone = ?, recipient_name = ?, recipient_phone = ?, description = ?, quantity = ?, photo_uri = ?,
         pickup_address = ?, dropoff_address = ?, date = ?, time = ?, price_cents = ?, payment_method = ?, notes = ?, trip_id = ?, vehicle_id = COALESCE(?, vehicle_id), updated_at = ?
       WHERE id = ?`,
      [
        d.senderName.trim(), opt(d.senderPhone), opt(d.recipientName), opt(d.recipientPhone), d.description.trim(), d.quantity, d.photoUri === undefined ? cur.photoUri : d.photoUri,
        opt(d.pickupAddress), d.dropoffAddress.trim(), d.date, opt(d.time), d.priceCents, d.paymentMethod ?? null, opt(d.notes), d.tripId ?? null,
        trip?.vehicleId ?? null, nowISO(), id,
      ],
    );
    await db.run("UPDATE trip_stops SET status = 'cancelada' WHERE delivery_id = ? AND status = 'pendente'", [id]);
    if (trip) await addDeliveryStops(db, id, trip.id, d);
  });
}

const FLOW: Record<DeliveryStatus, DeliveryStatus[]> = {
  agendado: ['aguardando_coleta', 'coletado', 'em_transporte', 'entregue', 'cancelado'],
  aguardando_coleta: ['coletado', 'cancelado'],
  coletado: ['em_transporte', 'entregue', 'cancelado'],
  em_transporte: ['entregue', 'cancelado'],
  entregue: [],
  cancelado: [],
};

export async function setDeliveryStatus(db: Db, id: string, status: DeliveryStatus): Promise<void> {
  await db.transaction(async () => {
    const d = await getDelivery(db, id);
    if (!d) throw new DomainError('Frete não encontrado');
    if (!FLOW[d.status].includes(status)) throw new DomainError('Mudança de situação não permitida');
    await db.run('UPDATE deliveries SET status = ?, updated_at = ? WHERE id = ?', [status, nowISO(), id]);
    if (status === 'coletado') await db.run("UPDATE trip_stops SET status = 'concluida' WHERE delivery_id = ? AND kind = 'coleta'", [id]);
    if (status === 'entregue') await db.run("UPDATE trip_stops SET status = 'concluida' WHERE delivery_id = ? AND status = 'pendente'", [id]);
    if (status === 'cancelado') await db.run("UPDATE trip_stops SET status = 'cancelada' WHERE delivery_id = ? AND status = 'pendente'", [id]);
  });
}

export function nextDeliveryAction(s: DeliveryStatus): { status: DeliveryStatus; label: string } | null {
  switch (s) {
    case 'agendado':
    case 'aguardando_coleta':
      return { status: 'coletado', label: 'Confirmar coleta' };
    case 'coletado':
      return { status: 'em_transporte', label: 'Saiu para entrega' };
    case 'em_transporte':
      return { status: 'entregue', label: 'Confirmar entrega' };
    default:
      return null;
  }
}
