/** @jest-environment node */
import { dbWithCar } from '../helpers/testDb';
import { parseCommand } from '@/domain/voice/parser';
import { executePlan, planCommand, type VoicePlan } from '@/services/voiceAssistant';
import { createCustomer } from '@/database/repositories/customers';
import { createTrip } from '@/database/repositories/trips';
import { createReservation, reservationsForTrip } from '@/database/repositories/reservations';
import { financeSummary, registerPayment } from '@/database/repositories/finance';

const TODAY = '2026-11-27';
const confirm = (p: VoicePlan) => {
  if (p.type !== 'confirmar') throw new Error(`esperava confirmação, veio ${p.type}: ${JSON.stringify(p)}`);
  return p;
};

async function setup() {
  const { db } = await dbWithCar();
  const maria = await createCustomer(db, { name: 'Maria Souza', nickname: 'Dona Maria' });
  const trip = await createTrip(db, { date: '2026-11-28', departureTime: '07:00', origin: 'JP', destination: 'CG' });
  return { db, maria, trip };
}

describe('voice assistant', () => {
  it('books the main example after the driver picks a seat', async () => {
    const { db, maria, trip } = await setup();
    const plan = confirm(await planCommand(db, parseCommand('Agende Dona Maria para amanhã às sete da manhã, com destino ao Centro, por quarenta reais.', TODAY), TODAY));
    expect(plan.ctx).toMatchObject({ customerId: maria, tripId: trip });
    expect(plan.seatChoices?.map((s) => s.id)).toEqual(['fd', 'te', 'tc', 'td']);
    await expect(executePlan(db, plan, {}, TODAY)).rejects.toThrow('Escolha o banco');
    expect(await reservationsForTrip(db, trip)).toHaveLength(0);
    await executePlan(db, plan, { seat: 'te' }, TODAY);
    const [r] = await reservationsForTrip(db, trip);
    expect(r).toMatchObject({ seatKey: 'te', fareCents: 4000, dropoffAddress: 'Centro' });
  });

  it('offers to register an unknown passenger', async () => {
    const { db, trip } = await setup();
    const plan = confirm(await planCommand(db, parseCommand('Coloque José no banco da frente amanhã às 7', TODAY), TODAY));
    expect(plan.customerChoices?.at(-1)?.id).toBe('novo');
    await executePlan(db, plan, { customer: plan.customerChoices!.at(-1)!.value }, TODAY);
    expect((await reservationsForTrip(db, trip))[0].customerName).toBe('José');
  });

  it('changes seat when the passenger already has one', async () => {
    const { db, maria, trip } = await setup();
    await createReservation(db, { tripId: trip, customerId: maria, seatKey: 'fd', fareCents: 4000 });
    const plan = confirm(await planCommand(db, parseCommand('Coloque Dona Maria no banco de trás à direita amanhã às 7', TODAY), TODAY));
    await executePlan(db, plan, {}, TODAY);
    const res = await reservationsForTrip(db, trip);
    expect(res).toHaveLength(1);
    expect(res[0].seatKey).toBe('td');
  });

  it('explains when there is no trip at that time', async () => {
    const { db } = await setup();
    const plan = await planCommand(db, parseCommand('Agende Dona Maria amanhã às 15h', TODAY), TODAY);
    expect(plan.type).toBe('erro');
  });

  it('cancels only after confirmation', async () => {
    const { db, maria, trip } = await setup();
    await createReservation(db, { tripId: trip, customerId: maria, seatKey: 'fd', fareCents: 4000 });
    const plan = confirm(await planCommand(db, parseCommand('Cancele a reserva de Maria', TODAY), TODAY));
    expect(await reservationsForTrip(db, trip)).toHaveLength(1);
    await executePlan(db, plan, {}, TODAY);
    expect(await reservationsForTrip(db, trip)).toHaveLength(0);
  });

  it('answers money questions from the database', async () => {
    const { db, maria } = await setup();
    const t = await createTrip(db, { date: TODAY, departureTime: '07:00', origin: 'JP', destination: 'CG' });
    const r = await createReservation(db, { tripId: t, customerId: maria, seatKey: 'fd', fareCents: 4000 });
    await registerPayment(db, { reservationId: r, amountCents: 1500, method: 'pix', date: TODAY, idempotencyKey: 'a' });
    const plan = await planCommand(db, parseCommand('Quanto ganhei hoje?', TODAY), TODAY);
    expect(plan.type === 'resposta' && plan.lines[0]).toBe('Você recebeu R$ 15,00 hoje');
    const pend = await planCommand(db, parseCommand('Quais passageiros ainda não pagaram?', TODAY), TODAY);
    expect(pend.type === 'resposta' && pend.lines[0]).toContain('falta R$ 25,00');
  });

  it('registers fuel and expenses as finance entries', async () => {
    const { db } = await setup();
    await executePlan(db, confirm(await planCommand(db, parseCommand('Abasteci cento e cinquenta reais hoje', TODAY), TODAY)), {}, TODAY);
    await executePlan(db, confirm(await planCommand(db, parseCommand('Gastei vinte reais com lavagem', TODAY), TODAY)), {}, TODAY);
    const s = await financeSummary(db, TODAY, TODAY);
    expect(s.expensesCents).toBe(17000);
  });

  it('asks for the amount when fuel has only litres', async () => {
    const { db } = await setup();
    const plan = confirm(await planCommand(db, parseCommand('Abasteci vinte litros', TODAY), TODAY));
    expect(plan.missing).toEqual(['amountCents']);
    await expect(executePlan(db, plan, {}, TODAY)).rejects.toThrow('Falta informar');
  });
});
