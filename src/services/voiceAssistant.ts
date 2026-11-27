import type { Db } from '@/database/db';
import { DomainError } from '@/database/db';
import { createCustomer, listCustomers } from '@/database/repositories/customers';
import { createDelivery, listDeliveries, OPEN_DELIVERY_STATUSES } from '@/database/repositories/deliveries';
import { addEntry, financeSummary } from '@/database/repositories/finance';
import { changeSeat, createReservation, pendingReservations, reservationsForTrip, cancelReservation } from '@/database/repositories/reservations';
import { listStops, listTrips, nextTrip, tripSeats } from '@/database/repositories/trips';
import { addFuel, addManualMileage, upcomingMaintenance, vehicleConsumption } from '@/database/repositories/vehicleCare';
import { getActiveVehicle, vehicleStats } from '@/database/repositories/vehicles';
import { formatShortDate, periodRange, relativeDayLabel, timeToMinutes, todayISO } from '@/domain/dates';
import { splitRoute } from '@/domain/maps';
import { formatBRL, PAYMENT_METHOD_LABEL } from '@/domain/money';
import { SEAT_LABEL, type SeatKey } from '@/domain/vehicles';
import { EXPENSE_CATEGORY_LABEL, INTENT_LABEL, type CommandEntities, type Intent, type ParsedCommand } from '@/domain/voice/parser';
import { matchNames } from '@/domain/voice/text';
import type { Customer, Trip } from '@/types/models';

/**
 * Turns a parsed command into either an answer (read-only) or an action that waits for
 * the driver's confirmation. The assistant never writes SQL itself: every change goes
 * through the same repository functions the screens use.
 */

export interface Field {
  label: string;
  value: string;
  warn?: boolean;
}

export type Choice<T> = { id: string; label: string; detail?: string; value: T };

export type VoicePlan =
  | { type: 'resposta'; intent: Intent; title: string; lines: string[]; speak: string; links?: { label: string; url: string }[] }
  | {
      type: 'confirmar';
      intent: Intent;
      title: string;
      fields: Field[];
      /** Fields the driver must still type (shown as inputs). */
      missing: (keyof CommandEntities)[];
      /** When the name matched several people, or none. */
      customerChoices?: Choice<Customer | { newName: string }>[];
      seatChoices?: Choice<SeatKey>[];
      reservationChoices?: Choice<string>[];
      entities: CommandEntities;
      /** Context resolved while planning, reused on execution. */
      ctx: { tripId?: string; customerId?: string; newCustomerName?: string; reservationId?: string; existingReservationId?: string };
    }
  | { type: 'erro'; intent: Intent; message: string; action?: { label: string; route: string } };

export const MISSING_LABEL: Partial<Record<keyof CommandEntities, string>> = {
  name: 'Nome do passageiro',
  date: 'Data (ex.: 28/11)',
  time: 'Horário (ex.: 07:00)',
  seat: 'Banco',
  destination: 'Destino',
  amountCents: 'Valor (R$)',
  km: 'Quilômetros rodados',
  category: 'Categoria',
  liters: 'Litros',
};

const answer = (intent: Intent, title: string, lines: string[], links?: { label: string; url: string }[]): VoicePlan => ({
  type: 'resposta',
  intent,
  title,
  lines,
  speak: lines.join('. '),
  links,
});

async function findTrip(db: Db, date: string, time?: string): Promise<{ trip: Trip | null; many: Trip[] }> {
  const trips = await listTrips(db, { from: date, to: date, status: ['agendada', 'em_andamento'] });
  if (!time) return { trip: trips.length === 1 ? trips[0] : null, many: trips };
  const target = timeToMinutes(time);
  const close = trips
    .map((t) => ({ t, d: Math.abs(timeToMinutes(t.departureTime) - target) }))
    .filter((x) => x.d <= 30)
    .sort((a, b) => a.d - b.d);
  return { trip: close[0]?.t ?? null, many: trips };
}

const tripLabel = (t: Trip) => `${relativeDayLabel(t.date)} ${t.departureTime} → ${t.destination}`;

export async function planCommand(db: Db, cmd: ParsedCommand, today: string = todayISO()): Promise<VoicePlan> {
  const e = cmd.entities;
  const intent = cmd.intent;
  try {
    switch (intent) {
      case 'criar_reserva':
        return await planReservation(db, cmd, today);
      case 'cancelar_reserva':
        return await planCancel(db, cmd, today);
      case 'registrar_frete':
        return {
          type: 'confirmar', intent, title: INTENT_LABEL[intent], entities: e, missing: cmd.missing, ctx: {},
          fields: [
            { label: 'Valor', value: e.amountCents != null ? formatBRL(e.amountCents) : '—' },
            { label: 'Entrega em', value: e.destination ?? '—' },
            { label: 'Data', value: e.date ? relativeDayLabel(e.date, today) : '—' },
            { label: 'Remetente', value: 'A informar depois', warn: true },
          ],
        };
      case 'registrar_abastecimento': {
        const v = await getActiveVehicle(db);
        if (!v) return { type: 'erro', intent, message: 'Cadastre um veículo primeiro.' };
        const missing = e.amountCents == null ? (['amountCents'] as const) : [];
        return {
          type: 'confirmar', intent, title: INTENT_LABEL[intent], entities: e, missing: [...missing], ctx: {},
          fields: [
            { label: 'Valor pago', value: e.amountCents != null ? formatBRL(e.amountCents) : '—' },
            { label: 'Litros', value: e.liters != null ? `${e.liters.toLocaleString('pt-BR')} L` : 'Não informado' },
            { label: 'Data', value: relativeDayLabel(e.date ?? today, today) },
            { label: 'Carro', value: v.model },
          ],
        };
      }
      case 'registrar_km':
        return {
          type: 'confirmar', intent, title: INTENT_LABEL[intent], entities: e, missing: cmd.missing, ctx: {},
          fields: [
            { label: 'Distância', value: e.km != null ? `${e.km.toLocaleString('pt-BR')} km` : '—' },
            { label: 'Data', value: relativeDayLabel(e.date ?? today, today) },
            { label: 'Origem', value: 'Informado pelo motorista' },
          ],
        };
      case 'registrar_despesa':
        return {
          type: 'confirmar', intent, title: INTENT_LABEL[intent], entities: e, missing: cmd.missing, ctx: {},
          fields: [
            { label: 'Valor', value: e.amountCents != null ? formatBRL(e.amountCents) : '—' },
            { label: 'Categoria', value: e.category ? EXPENSE_CATEGORY_LABEL[e.category] : '—' },
            { label: 'Data', value: relativeDayLabel(e.date ?? today, today) },
            ...(e.paymentMethod ? [{ label: 'Pagamento', value: PAYMENT_METHOD_LABEL[e.paymentMethod] }] : []),
          ],
        };
      case 'consultar_ganhos': {
        const r = periodRange(e.period ?? 'dia', today);
        const s = await financeSummary(db, r.start, r.end);
        const when = periodWords(e.period ?? 'dia');
        return answer(intent, `Ganhos ${when}`, [
          `Você recebeu ${formatBRL(s.receivedCents)} ${when}`,
          `Ainda há ${formatBRL(s.pendingCents)} a receber`,
          `Despesas registradas: ${formatBRL(s.expensesCents)}`,
        ]);
      }
      case 'consultar_gastos': {
        const r = periodRange(e.period ?? 'mes', today);
        const s = await financeSummary(db, r.start, r.end);
        const when = periodWords(e.period ?? 'mes');
        if (e.category) {
          const c = s.expensesByCategory.find((x) => x.category === e.category)?.cents ?? 0;
          return answer(intent, `Gastos com ${EXPENSE_CATEGORY_LABEL[e.category].toLowerCase()}`, [
            `Você gastou ${formatBRL(c)} com ${EXPENSE_CATEGORY_LABEL[e.category].toLowerCase()} ${when}`,
          ]);
        }
        return answer(intent, `Gastos ${when}`, [`Você gastou ${formatBRL(s.expensesCents)} ${when}`]);
      }
      case 'consultar_pendentes': {
        const list = await pendingReservations(db);
        if (!list.length) return answer(intent, 'Pagamentos pendentes', ['Nenhum passageiro com pagamento pendente']);
        return answer(
          intent,
          'Pagamentos pendentes',
          list.slice(0, 8).map((r) => `${r.customerName}: falta ${formatBRL(r.fareCents - r.paidCents)} (${relativeDayLabel(r.tripDate, today)} ${r.tripTime})`),
        );
      }
      case 'listar_passageiros': {
        const date = e.date ?? today;
        const trips = await listTrips(db, { from: date, to: date, status: ['agendada', 'em_andamento', 'concluida'] });
        if (!trips.length) return answer(intent, 'Passageiros', [`Nenhuma viagem ${relativeDayLabel(date, today).toLowerCase()}`]);
        const lines: string[] = [];
        for (const t of trips) {
          const res = await reservationsForTrip(db, t.id);
          lines.push(`${t.departureTime} → ${t.destination}: ${res.length ? res.map((r) => r.customerNickname ?? r.customerName).join(', ') : 'sem passageiros'}`);
        }
        return answer(intent, `Passageiros · ${relativeDayLabel(date, today)}`, lines);
      }
      case 'consultar_vagas': {
        const date = e.date ?? today;
        const { trip, many } = await findTrip(db, date, e.time);
        const t = trip ?? (many.length === 1 ? many[0] : null);
        if (!t) {
          if (!many.length) return answer(intent, 'Vagas', [`Nenhuma viagem ${relativeDayLabel(date, today).toLowerCase()}`]);
          const lines: string[] = [];
          for (const x of many) lines.push(`${x.departureTime} → ${x.destination}: ${(await freeSeats(db, x)).length} vagas`);
          return answer(intent, 'Vagas', lines);
        }
        const free = await freeSeats(db, t);
        return answer(intent, `Vagas · ${t.departureTime}`, [
          `${free.length === 0 ? 'Nenhuma vaga' : free.length === 1 ? '1 vaga livre' : `${free.length} vagas livres`} na viagem ${tripLabel(t)}`,
          ...(free.length ? [`Livres: ${free.map((s) => SEAT_LABEL[s].toLowerCase()).join(', ')}`] : []),
        ]);
      }
      case 'abrir_rota': {
        const t = await nextTrip(db);
        if (!t) return answer(intent, 'Rota', ['Nenhuma viagem agendada']);
        const stops = (await listStops(db, t.id)).filter((s) => s.status === 'pendente');
        const urls = splitRoute(stops.map((s) => ({ address: s.address, lat: s.lat, lng: s.lng })));
        return answer(
          intent,
          `Rota · ${tripLabel(t)}`,
          [`${stops.length} paradas pendentes`],
          urls.map((url, i) => ({ label: urls.length > 1 ? `Abrir trecho ${i + 1}` : 'Abrir no Google Maps', url })),
        );
      }
      case 'consultar_fretes_pendentes': {
        const list = await listDeliveries(db, { status: OPEN_DELIVERY_STATUSES });
        if (!list.length) return answer(intent, 'Fretes pendentes', ['Nenhum frete em aberto']);
        return answer(intent, 'Fretes pendentes', list.slice(0, 8).map((d) => `${d.description} → ${d.dropoffAddress} (${formatShortDate(d.date)})`));
      }
      case 'consultar_consumo': {
        const v = await getActiveVehicle(db);
        if (!v) return { type: 'erro', intent, message: 'Cadastre um veículo primeiro.' };
        const c = await vehicleConsumption(db, v.id);
        if (c.kmPerLiter == null) return answer(intent, 'Consumo', ['Ainda não há dados suficientes. Registre pelo menos dois abastecimentos com tanque cheio e hodômetro.']);
        return answer(intent, 'Consumo', [`Média de ${c.kmPerLiter.toFixed(1).replace('.', ',')} km por litro`, `Baseado em ${c.km.toLocaleString('pt-BR')} km`]);
      }
      case 'consultar_manutencao': {
        const v = await getActiveVehicle(db);
        if (!v) return { type: 'erro', intent, message: 'Cadastre um veículo primeiro.' };
        const up = await upcomingMaintenance(db, v.id, v.currentKm, today);
        if (!up.length) return answer(intent, 'Manutenção', ['Nenhuma manutenção programada. Informe a próxima ao registrar uma manutenção.']);
        return answer(
          intent,
          'Próximas manutenções',
          up.slice(0, 4).map((u) => {
            const parts = [u.kmLeft != null ? (u.kmLeft <= 0 ? `vencida há ${-u.kmLeft} km` : `em ${u.kmLeft} km`) : null, u.record.nextDate ? `até ${formatShortDate(u.record.nextDate)}` : null];
            return `${categoryName(u.record.category)}: ${parts.filter(Boolean).join(' ou ')}`;
          }),
        );
      }
      case 'faturamento_veiculo': {
        const v = await getActiveVehicle(db);
        if (!v) return { type: 'erro', intent, message: 'Cadastre um veículo primeiro.' };
        const s = await vehicleStats(db, v);
        return answer(intent, `Faturamento · ${v.model}`, [
          `Recebido com o carro atual: ${formatBRL(s.revenueCents)}`,
          `Saldo operacional: ${formatBRL(s.balanceCents)}`,
          `${s.trips} viagens concluídas`,
        ]);
      }
      default:
        return {
          type: 'erro',
          intent,
          message: 'Não entendi o comando. Tente, por exemplo: "Agende Dona Maria amanhã às 7 por 40 reais" ou "Quanto ganhei hoje?"',
        };
    }
  } catch (err) {
    return { type: 'erro', intent, message: err instanceof DomainError ? err.message : 'Não foi possível consultar os dados agora.' };
  }
}

const categoryName = (c: string) => (({ troca_oleo: 'Troca de óleo', revisao: 'Revisão', pneus: 'Pneus' }) as Record<string, string>)[c] ?? c.replace('_', ' ');

function periodWords(p: string) {
  return ({ dia: 'hoje', semana: 'nesta semana', mes: 'neste mês', ano: 'neste ano' } as Record<string, string>)[p] ?? '';
}

async function freeSeats(db: Db, t: Trip): Promise<SeatKey[]> {
  return (await tripSeats(db, t)).filter((s) => !s.reservation && !s.block).map((s) => s.seatKey);
}

async function planReservation(db: Db, cmd: ParsedCommand, today: string): Promise<VoicePlan> {
  const e = cmd.entities;
  const intent = cmd.intent;
  const missing = cmd.missing.filter((m) => m !== 'seat');
  const fields: Field[] = [];
  const ctx: Extract<VoicePlan, { type: 'confirmar' }>['ctx'] = {};
  let customerChoices: Choice<Customer | { newName: string }>[] | undefined;
  let seatChoices: Choice<SeatKey>[] | undefined;

  if (e.name) {
    const matches = matchNames(e.name, await listCustomers(db));
    const strong = matches.filter((m) => m.score >= 0.9);
    if (strong.length === 1 && (matches.length === 1 || matches[1].score < strong[0].score - 0.05)) {
      ctx.customerId = strong[0].candidate.id;
      fields.push({ label: 'Passageiro', value: describeCustomer(strong[0].candidate, e.name) });
    } else {
      customerChoices = [
        ...matches.slice(0, 4).map((m) => ({ id: m.candidate.id, label: m.candidate.name, detail: m.candidate.nickname ?? m.candidate.phone ?? undefined, value: m.candidate })),
        { id: 'novo', label: `Cadastrar "${e.name}"`, detail: 'Novo cliente', value: { newName: e.name } },
      ];
      fields.push({ label: 'Passageiro', value: matches.length ? `"${e.name}" — escolha abaixo` : `"${e.name}" — cliente novo?`, warn: true });
    }
  }

  if (e.date && e.time) {
    const { trip } = await findTrip(db, e.date, e.time);
    if (!trip) {
      return {
        type: 'erro',
        intent,
        message: `Não há viagem ${relativeDayLabel(e.date, today).toLowerCase()} perto das ${e.time}. Crie a viagem primeiro e repita o comando.`,
        action: { label: 'Criar viagem', route: `/viagem/editar?date=${e.date}&time=${e.time}` },
      };
    }
    ctx.tripId = trip.id;
    fields.push({ label: 'Viagem', value: tripLabel(trip) });
    const seats = await tripSeats(db, trip);
    const existing = ctx.customerId ? seats.find((s) => s.reservation?.customerId === ctx.customerId) : undefined;
    if (existing) ctx.existingReservationId = existing.reservation!.id;
    const free = seats.filter((s) => !s.reservation && !s.block).map((s) => s.seatKey);
    if (!free.length && !existing) return { type: 'erro', intent, message: `A viagem ${tripLabel(trip)} está lotada.` };
    if (e.seat && free.includes(e.seat)) {
      fields.push({ label: 'Banco', value: SEAT_LABEL[e.seat] });
    } else {
      if (e.seat) fields.push({ label: 'Banco', value: `${SEAT_LABEL[e.seat]} está ocupado — escolha outro`, warn: true });
      seatChoices = free.map((s) => ({ id: s, label: SEAT_LABEL[s], value: s }));
      if (!e.seat) fields.push({ label: 'Banco', value: 'Escolha abaixo', warn: true });
    }
    if (existing) fields.push({ label: 'Atenção', value: `Já reservado no ${SEAT_LABEL[existing.seatKey].toLowerCase()}. Confirmar vai trocar de banco.`, warn: true });
  } else {
    if (e.date) fields.push({ label: 'Data', value: relativeDayLabel(e.date, today) });
    if (e.time) fields.push({ label: 'Horário', value: e.time });
  }
  if (e.destination) fields.push({ label: 'Destino', value: e.destination });
  if (e.amountCents != null) fields.push({ label: 'Valor', value: formatBRL(e.amountCents) });
  if (e.paymentMethod) fields.push({ label: 'Pagamento', value: PAYMENT_METHOD_LABEL[e.paymentMethod] });

  return { type: 'confirmar', intent, title: INTENT_LABEL[intent], fields, missing, customerChoices, seatChoices, entities: e, ctx };
}

function describeCustomer(c: Customer, spoken: string) {
  return c.nickname && c.nickname.toLowerCase() !== c.name.toLowerCase() ? `${c.name} (${c.nickname})` : spoken.toLowerCase() === c.name.toLowerCase() ? c.name : `${c.name}`;
}

async function planCancel(db: Db, cmd: ParsedCommand, today: string): Promise<VoicePlan> {
  const e = cmd.entities;
  if (!e.name) return { type: 'confirmar', intent: cmd.intent, title: INTENT_LABEL[cmd.intent], fields: [], missing: ['name'], entities: e, ctx: {} };
  const matches = matchNames(e.name, await listCustomers(db)).map((m) => m.candidate.id);
  const upcoming = (await pendingOrFutureReservations(db, today)).filter((r) => matches.includes(r.customerId) && (!e.date || r.tripDate === e.date));
  if (!upcoming.length) return { type: 'erro', intent: cmd.intent, message: `Não encontrei reserva futura de "${e.name}".` };
  const choices = upcoming.map((r) => ({
    id: r.id,
    label: `${r.customerName} · ${relativeDayLabel(r.tripDate, today)} ${r.tripTime}`,
    detail: `${SEAT_LABEL[r.seatKey]} → ${r.tripDestination}`,
    value: r.id,
  }));
  if (choices.length === 1) {
    return {
      type: 'confirmar', intent: cmd.intent, title: INTENT_LABEL[cmd.intent], entities: e, missing: [], ctx: { reservationId: choices[0].id },
      fields: [
        { label: 'Passageiro', value: upcoming[0].customerName },
        { label: 'Viagem', value: `${relativeDayLabel(upcoming[0].tripDate, today)} ${upcoming[0].tripTime} → ${upcoming[0].tripDestination}` },
        { label: 'Banco', value: SEAT_LABEL[upcoming[0].seatKey] },
      ],
    };
  }
  return {
    type: 'confirmar', intent: cmd.intent, title: INTENT_LABEL[cmd.intent], entities: e, missing: [], ctx: {}, reservationChoices: choices,
    fields: [{ label: 'Atenção', value: `Há ${choices.length} reservas parecidas. Escolha qual cancelar.`, warn: true }],
  };
}

async function pendingOrFutureReservations(db: Db, today: string) {
  const rows = await db.all<{ id: string; customer_id: string; customer_name: string; seat_key: SeatKey; trip_date: string; trip_time: string; trip_destination: string }>(
    `SELECT r.id, r.customer_id, c.name AS customer_name, r.seat_key, t.date AS trip_date, t.departure_time AS trip_time, t.destination AS trip_destination
       FROM reservations r JOIN trips t ON t.id = r.trip_id JOIN customers c ON c.id = r.customer_id
      WHERE r.status = 'reservado' AND t.status = 'agendada' AND t.date >= ? ORDER BY t.date, t.departure_time`,
    [today],
  );
  return rows.map((r) => ({
    id: r.id, customerId: r.customer_id, customerName: r.customer_name, seatKey: r.seat_key, tripDate: r.trip_date, tripTime: r.trip_time, tripDestination: r.trip_destination,
  }));
}

export interface ExecChoices {
  customer?: Customer | { newName: string };
  seat?: SeatKey;
  reservationId?: string;
}

/** Runs a confirmed plan. Returns a short message and, when the record needs completing, where to go next. */
export async function executePlan(
  db: Db,
  plan: Extract<VoicePlan, { type: 'confirmar' }>,
  choices: ExecChoices,
  today: string = todayISO(),
): Promise<{ message: string; route?: string }> {
  if (plan.missing.length) throw new DomainError(`Falta informar: ${plan.missing.map((m) => MISSING_LABEL[m] ?? m).join(', ')}`);
  const e = plan.entities;
  switch (plan.intent) {
    case 'criar_reserva': {
      if (!plan.ctx.tripId) throw new DomainError('Escolha a viagem');
      const seat = choices.seat ?? (plan.seatChoices ? undefined : e.seat);
      if (!seat) throw new DomainError('Escolha o banco');
      if (plan.ctx.existingReservationId) {
        await changeSeat(db, plan.ctx.existingReservationId, seat);
        return { message: `Banco trocado para ${SEAT_LABEL[seat].toLowerCase()}` };
      }
      let customerId = plan.ctx.customerId;
      const chosen = choices.customer;
      if (!customerId && chosen) customerId = 'newName' in chosen ? await createCustomer(db, { name: chosen.newName }) : chosen.id;
      if (!customerId) throw new DomainError('Escolha o passageiro');
      await createReservation(db, {
        tripId: plan.ctx.tripId, customerId, seatKey: seat, dropoffAddress: e.destination ?? null, fareCents: e.amountCents ?? 0,
        paymentMethod: e.paymentMethod ?? null,
      });
      return { message: 'Reserva criada' };
    }
    case 'cancelar_reserva': {
      const id = plan.ctx.reservationId ?? choices.reservationId;
      if (!id) throw new DomainError('Escolha a reserva');
      await cancelReservation(db, id);
      return { message: 'Reserva cancelada' };
    }
    case 'registrar_frete': {
      const id = await createDelivery(db, {
        senderName: 'A informar', description: 'Frete registrado por voz', quantity: 1, dropoffAddress: e.destination!, date: e.date ?? today,
        priceCents: e.amountCents!, paymentMethod: e.paymentMethod ?? null,
      });
      return { message: 'Frete registrado. Complete o remetente e a descrição.', route: `/frete/editar?id=${id}` };
    }
    case 'registrar_abastecimento': {
      const v = await getActiveVehicle(db);
      if (!v) throw new DomainError('Cadastre um veículo primeiro');
      await addFuel(db, { vehicleId: v.id, date: e.date ?? today, totalCents: e.amountCents!, liters: e.liters ?? null, odometerKm: null, fullTank: false, paymentMethod: e.paymentMethod ?? null });
      return { message: 'Abastecimento registrado' };
    }
    case 'registrar_km': {
      const v = await getActiveVehicle(db);
      if (!v) throw new DomainError('Cadastre um veículo primeiro');
      await addManualMileage(db, { vehicleId: v.id, date: e.date ?? today, distanceKm: e.km! });
      return { message: 'Quilometragem registrada' };
    }
    case 'registrar_despesa':
      await addEntry(db, { kind: 'despesa', category: e.category!, amountCents: e.amountCents!, date: e.date ?? today, paymentMethod: e.paymentMethod ?? null, description: 'Registrado por voz' });
      return { message: 'Despesa registrada' };
    default:
      throw new DomainError('Este comando não altera dados');
  }
}
