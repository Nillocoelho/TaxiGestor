/** @jest-environment node */
import { parseCommand, extractTime, extractAmount } from '@/domain/voice/parser';
import { fold, matchNames, wordsToDigits } from '@/domain/voice/text';

// Friday, 27 November 2026
const TODAY = '2026-11-27';

describe('wordsToDigits', () => {
  it.each([
    ['quarenta reais', '40 reais'],
    ['cento e cinquenta reais', '150 reais'],
    ['duzentos e trinta quilometros', '230 quilometros'],
    ['dois mil e quinhentos', '2500'],
    ['mil e duzentos', '1200'],
    ['vinte e cinco litros', '25 litros'],
    ['registre um frete', 'registre um frete'],
    ['sete e meia', '7 e meia'],
  ])('%s -> %s', (input, expected) => {
    expect(wordsToDigits(fold(input))).toBe(expected);
  });
});

describe('extractTime', () => {
  it.each([
    ['as 7 da manha', '07:00'],
    ['as 7 e meia', '07:30'],
    ['as 2 da tarde', '14:00'],
    ['as 8 da noite', '20:00'],
    ['viagem das 8', '08:00'],
    ['as 14h30', '14:30'],
    ['meio-dia', '12:00'],
    ['7:15', '07:15'],
  ])('%s -> %s', (input, expected) => {
    expect(extractTime(input)).toBe(expected);
  });

  it('does not read money as time', () => {
    expect(extractTime('frete de 50 reais')).toBeUndefined();
  });
});

describe('extractAmount', () => {
  it.each([
    ['40 reais', 4000],
    ['r$ 35,50', 3550],
    ['40 reais e 50 centavos', 4050],
    ['por 40', 4000],
    ['1.200 reais', 120000],
  ])('%s -> %d', (input, cents) => {
    expect(extractAmount(input)).toBe(cents);
  });
});

describe('parseCommand', () => {
  it('creates a reservation from the main example', () => {
    const c = parseCommand('Agende Dona Maria para amanhã às sete da manhã, com destino ao Centro, por quarenta reais.', TODAY);
    expect(c.intent).toBe('criar_reserva');
    expect(c.entities).toMatchObject({ name: 'Dona Maria', date: '2026-11-28', time: '07:00', destination: 'Centro', amountCents: 4000 });
    expect(c.missing).toEqual(['seat']);
  });

  it('keeps accents in names and reads the seat', () => {
    const c = parseCommand('Coloque José no banco da frente na viagem das oito', TODAY);
    expect(c.intent).toBe('criar_reserva');
    expect(c.entities).toMatchObject({ name: 'José', seat: 'fd', time: '08:00' });
    expect(c.missing).toEqual(['date']);
  });

  it.each([
    ['Quais são os passageiros de amanhã?', 'listar_passageiros'],
    ['Quantas vagas tenho na viagem das sete?', 'consultar_vagas'],
    ['Cancele a reserva de Maria.', 'cancelar_reserva'],
    ['Registre um frete de cinquenta reais para Mangabeira.', 'registrar_frete'],
    ['Abasteci cento e cinquenta reais hoje.', 'registrar_abastecimento'],
    ['Abasteci vinte litros.', 'registrar_abastecimento'],
    ['Rodei duzentos e trinta quilômetros hoje.', 'registrar_km'],
    ['Quanto ganhei hoje?', 'consultar_ganhos'],
    ['Quanto gastei com combustível este mês?', 'consultar_gastos'],
    ['Quais passageiros ainda não pagaram?', 'consultar_pendentes'],
    ['Abra a rota da próxima viagem.', 'abrir_rota'],
    ['Quais são meus fretes pendentes?', 'consultar_fretes_pendentes'],
    ['Qual é o consumo médio do meu carro?', 'consultar_consumo'],
    ['Quando será a próxima troca de óleo?', 'consultar_manutencao'],
    ['Qual foi meu faturamento com o carro atual?', 'faturamento_veiculo'],
    ['Gastei vinte reais com lavagem', 'registrar_despesa'],
    ['bom dia tudo bem', 'desconhecido'],
  ])('%s -> %s', (text, intent) => {
    expect(parseCommand(text, TODAY).intent).toBe(intent);
  });

  it('extracts cancellation name', () => {
    expect(parseCommand('Cancele a reserva de Maria.', TODAY).entities.name).toBe('Maria');
  });

  it('extracts frete amount and destination, defaults date to today', () => {
    const c = parseCommand('Registre um frete de cinquenta reais para Mangabeira.', TODAY);
    expect(c.entities).toMatchObject({ amountCents: 5000, destination: 'Mangabeira', date: TODAY });
    expect(c.missing).toEqual([]);
  });

  it('extracts fuel litres and money', () => {
    expect(parseCommand('Abasteci vinte litros.', TODAY).entities.liters).toBe(20);
    expect(parseCommand('Abasteci cento e cinquenta reais hoje.', TODAY).entities.amountCents).toBe(15000);
  });

  it('extracts km and periods', () => {
    expect(parseCommand('Rodei duzentos e trinta quilômetros hoje.', TODAY).entities.km).toBe(230);
    expect(parseCommand('Quanto gastei com combustível este mês?', TODAY).entities).toMatchObject({ period: 'mes', category: 'combustivel' });
    expect(parseCommand('Quanto ganhei hoje?', TODAY).entities.period).toBe('dia');
  });

  it('resolves weekdays to the next occurrence', () => {
    expect(parseCommand('agende Ana para sábado às 9', TODAY).entities.date).toBe('2026-11-28');
    expect(parseCommand('agende Ana para sexta às 9', TODAY).entities.date).toBe('2026-12-04');
    expect(parseCommand('agende Ana dia 3 às 9', TODAY).entities.date).toBe('2026-12-03');
  });

  it('flags a missing amount on fuel without litres or money', () => {
    expect(parseCommand('abasteci hoje', TODAY).missing).toContain('amountCents');
  });
});

describe('matchNames', () => {
  const people = [
    { id: '1', name: 'Maria Souza', nickname: 'Dona Maria' },
    { id: '2', name: 'Mariana Lopes', nickname: null },
    { id: '3', name: 'José Lima', nickname: 'Seu José' },
  ];
  it('finds by nickname and by first name', () => {
    expect(matchNames('Dona Maria', people)[0].candidate.id).toBe('1');
    expect(matchNames('jose', people)[0].candidate.id).toBe('3');
  });
  it('returns several candidates for ambiguous names', () => {
    expect(matchNames('Maria', people).map((m) => m.candidate.id)).toContain('1');
  });
  it('returns nothing for unknown people', () => {
    expect(matchNames('Carlos', people)).toEqual([]);
  });
});
