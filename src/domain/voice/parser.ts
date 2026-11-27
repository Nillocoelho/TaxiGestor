import { addDays, parseISODate, todayISO, toISODate, type Period } from '../dates';
import type { SeatKey } from '../vehicles';
import type { PaymentMethod } from '../money';
import { fold, titleCase, wordsToDigits } from './text';

/**
 * Rule-based interpreter for Portuguese driver commands. It only turns text into a
 * structured command; it never touches the database. Execution happens in the voice
 * service after the driver confirms.
 */

export type Intent =
  | 'criar_reserva'
  | 'cancelar_reserva'
  | 'listar_passageiros'
  | 'consultar_vagas'
  | 'registrar_frete'
  | 'registrar_abastecimento'
  | 'registrar_km'
  | 'registrar_despesa'
  | 'consultar_ganhos'
  | 'consultar_gastos'
  | 'consultar_pendentes'
  | 'abrir_rota'
  | 'consultar_fretes_pendentes'
  | 'consultar_consumo'
  | 'consultar_manutencao'
  | 'faturamento_veiculo'
  | 'desconhecido';

export const INTENT_LABEL: Record<Intent, string> = {
  criar_reserva: 'Nova reserva',
  cancelar_reserva: 'Cancelar reserva',
  listar_passageiros: 'Passageiros',
  consultar_vagas: 'Vagas',
  registrar_frete: 'Novo frete',
  registrar_abastecimento: 'Abastecimento',
  registrar_km: 'Quilometragem',
  registrar_despesa: 'Nova despesa',
  consultar_ganhos: 'Ganhos',
  consultar_gastos: 'Gastos',
  consultar_pendentes: 'Pagamentos pendentes',
  abrir_rota: 'Abrir rota',
  consultar_fretes_pendentes: 'Fretes pendentes',
  consultar_consumo: 'Consumo',
  consultar_manutencao: 'Manutenção',
  faturamento_veiculo: 'Faturamento do carro',
  desconhecido: 'Não entendi',
};

export const EXPENSE_CATEGORIES = [
  'combustivel',
  'energia',
  'manutencao',
  'troca_oleo',
  'pneus',
  'lavagem',
  'estacionamento',
  'pedagio',
  'alimentacao',
  'seguro',
  'documentacao',
  'outras',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  combustivel: 'Combustível',
  energia: 'Recarga elétrica',
  manutencao: 'Manutenção',
  troca_oleo: 'Troca de óleo',
  pneus: 'Pneus',
  lavagem: 'Lavagem',
  estacionamento: 'Estacionamento',
  pedagio: 'Pedágio',
  alimentacao: 'Alimentação',
  seguro: 'Seguro',
  documentacao: 'Documentação',
  outras: 'Outras despesas',
};

export interface CommandEntities {
  name?: string;
  date?: string;
  time?: string;
  destination?: string;
  amountCents?: number;
  liters?: number;
  km?: number;
  seat?: SeatKey;
  period?: Period;
  category?: ExpenseCategory;
  paymentMethod?: PaymentMethod;
}

export interface ParsedCommand {
  intent: Intent;
  text: string;
  entities: CommandEntities;
  /** Required fields the driver still has to provide before the command can run. */
  missing: (keyof CommandEntities)[];
}

const QUESTION = /^(quanto|quantos|quantas|quais|qual|quem|quando|como)\b|\?\s*$/;

function detectIntent(t: string): Intent {
  const isQuestion = QUESTION.test(t.trim());
  if (/\b(quanto|qual)\b.*\b(faturei|faturamento|ganhei|rendeu)\b.*\b(carro|veiculo)\b/.test(t)) return 'faturamento_veiculo';
  if (/\bquanto\b.*\b(ganhei|faturei|recebi|entrou|faturamento)\b/.test(t) || /\b(meu|o) faturamento\b/.test(t)) return 'consultar_ganhos';
  if (/\bquanto\b.*\b(gastei|paguei|gasto|despesa)/.test(t)) return 'consultar_gastos';
  if (/\b(consumo|media de consumo|km por litro|quilometros por litro|fazendo por litro)\b/.test(t)) return 'consultar_consumo';
  if (/\b(troca de oleo|manutencao|revisao)\b/.test(t) && isQuestion) return 'consultar_manutencao';
  if (/\b(abasteci|abastecer|abastecimento|coloquei \d+ (reais|litros))\b/.test(t)) return 'registrar_abastecimento';
  if (/\b(rodei|percorri|andei)\b/.test(t)) return 'registrar_km';
  if (/\bcancel/.test(t)) return 'cancelar_reserva';
  if (/\bfretes?\b/.test(t) && (isQuestion || /\bpendentes?\b/.test(t))) return 'consultar_fretes_pendentes';
  if (/\bfrete\b/.test(t)) return 'registrar_frete';
  if (/\b(nao pagaram|nao pagou|devendo|pagamentos? pendentes?|falta pagar|faltam pagar)\b/.test(t)) return 'consultar_pendentes';
  if (/\bvagas?\b|\blugares? (livres?|vagos?|disponiveis?)\b/.test(t)) return 'consultar_vagas';
  if (/\b(quais|quem)\b.*\b(passageiros?|vai|viaja|vao)\b/.test(t) || /\blista de passageiros\b/.test(t)) return 'listar_passageiros';
  if (/\b(rota|navegar|navegacao|caminho)\b/.test(t)) return 'abrir_rota';
  if (/\b(gastei|paguei)\b/.test(t)) return 'registrar_despesa';
  if (/\b(agend|reserv|marqu|marca|marcar|coloqu|coloca|bota|bote|inclua|inclui|adicion)/.test(t)) return 'criar_reserva';
  return 'desconhecido';
}

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/\bdomingo\b/, 0],
  [/\bsegunda(-feira)?\b/, 1],
  [/\bterca(-feira)?\b/, 2],
  [/\bquarta(-feira)?\b/, 3],
  [/\bquinta(-feira)?\b/, 4],
  [/\bsexta(-feira)?\b/, 5],
  [/\bsabado\b/, 6],
];

export function extractDate(t: string, today: string): string | undefined {
  if (/\bdepois de amanha\b/.test(t)) return addDays(today, 2);
  if (/\bamanha\b/.test(t)) return addDays(today, 1);
  if (/\bhoje\b/.test(t)) return today;
  if (/\bontem\b/.test(t)) return addDays(today, -1);
  const slash = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
  if (slash) {
    const year = slash[3] ? (slash[3].length === 2 ? 2000 + Number(slash[3]) : Number(slash[3])) : Number(today.slice(0, 4));
    const d = new Date(year, Number(slash[2]) - 1, Number(slash[1]));
    if (d.getDate() === Number(slash[1])) return toISODate(d);
  }
  const dia = /\bdia (\d{1,2})\b/.exec(t);
  if (dia) {
    const n = Number(dia[1]);
    const ref = parseISODate(today);
    let d = new Date(ref.getFullYear(), ref.getMonth(), n);
    if (toISODate(d) < today) d = new Date(ref.getFullYear(), ref.getMonth() + 1, n);
    if (d.getDate() === n) return toISODate(d);
  }
  for (const [re, wd] of WEEKDAY_WORDS) {
    if (re.test(t)) {
      const cur = parseISODate(today).getDay();
      let diff = (wd - cur + 7) % 7;
      if (diff === 0) diff = 7;
      return addDays(today, diff);
    }
  }
  return undefined;
}

export function extractTime(t: string): string | undefined {
  if (/\bmeio[- ]dia\b/.test(t)) return t.match(/\bmeio[- ]dia e meia\b/) ? '12:30' : '12:00';
  if (/\bmeia[- ]noite\b/.test(t)) return '00:00';
  const hm = /\b(\d{1,2})\s*(?:h|:|horas? e)\s*(\d{2})\b/.exec(t);
  if (hm && Number(hm[1]) < 24 && Number(hm[2]) < 60) return fmt(Number(hm[1]), Number(hm[2]));
  const m =
    /\b(?:as|das|pras|pelas|por volta das|para as|na viagem das|viagem das)\s+(\d{1,2})(?:\s*(?:h|hs|horas?)\b)?(?:\s+e\s+(meia|\d{1,2}))?(?:\s+(?:da|de)\s+(manha|tarde|noite|madrugada))?/.exec(t) ??
    /\b(\d{1,2})\s*(?:h|hs|horas)\b(?:\s+e\s+(meia|\d{1,2}))?(?:\s+(?:da|de)\s+(manha|tarde|noite|madrugada))?/.exec(t);
  if (!m) return undefined;
  let h = Number(m[1]);
  const min = m[2] === 'meia' ? 30 : m[2] ? Number(m[2]) : 0;
  const part = m[3];
  if ((part === 'tarde' || part === 'noite') && h < 12) h += 12;
  if (part === 'madrugada' && h === 12) h = 0;
  if (h > 23 || min > 59) return undefined;
  return fmt(h, min);
}

const fmt = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

function toNumber(s: string): number {
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return Number(s);
}

export function extractAmount(t: string): number | undefined {
  const reais = /(?:r\$\s*)?(\d+(?:[.,]\d+)*)\s*(?:reais|real|conto|contos|pila)\b(?:\s+e\s+(\d{1,2})\s*centavos)?/.exec(t);
  if (reais) return Math.round(toNumber(reais[1]) * 100) + (reais[2] ? Number(reais[2]) : 0);
  const rs = /r\$\s*(\d+(?:[.,]\d+)*)/.exec(t);
  if (rs) return Math.round(toNumber(rs[1]) * 100);
  const por = /\b(?:por|valor de|cobrando|custou|de)\s+(\d+(?:,\d{1,2})?)\b(?!\s*(?:litros?|l\b|km|quilometros?|h\b|horas?|da manha|da tarde|da noite|\/))/.exec(t);
  if (por) return Math.round(toNumber(por[1]) * 100);
  return undefined;
}

function extractLiters(t: string): number | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:litros?|l)\b/.exec(t);
  return m ? toNumber(m[1]) : undefined;
}

function extractKm(t: string): number | undefined {
  const m = /(\d+(?:[.,]\d+)*)\s*(?:quilometros?|km|kms|quilometro)\b/.exec(t);
  return m ? toNumber(m[1]) : undefined;
}

export function extractSeat(t: string): SeatKey | undefined {
  if (/\b(banco da frente|na frente|da frente|dianteiro|carona|do lado do motorista|ao lado do motorista)\b/.test(t)) return 'fd';
  const back = /\b(atras|traseiro|de tras|banco de tras)\b/.test(t);
  if (back || /\bbanco\b/.test(t)) {
    if (/\besquerd/.test(t)) return 'te';
    if (/\bdireit/.test(t)) return 'td';
    if (/\b(no meio|do meio|central|meio)\b/.test(t)) return 'tc';
  }
  return undefined;
}

function extractPeriod(t: string): Period | undefined {
  if (/\b(hoje|ontem|no dia|do dia)\b/.test(t)) return 'dia';
  if (/\bsemana\b/.test(t)) return 'semana';
  if (/\b(mes|mensal)\b/.test(t)) return 'mes';
  if (/\b(ano|anual)\b/.test(t)) return 'ano';
  return undefined;
}

function extractCategory(t: string): ExpenseCategory | undefined {
  if (/\b(recarga|recarreguei|carregamento|kwh)\b/.test(t)) return 'energia';
  if (/\b(combustivel|gasolina|etanol|alcool|diesel|abastec)/.test(t)) return 'combustivel';
  if (/\btroca de oleo|\boleo\b/.test(t)) return 'troca_oleo';
  if (/\bpneus?\b/.test(t)) return 'pneus';
  if (/\b(lavagem|lava jato|lavar|lava-jato)\b/.test(t)) return 'lavagem';
  if (/\bestacionamento|\bestacionar/.test(t)) return 'estacionamento';
  if (/\bpedagio/.test(t)) return 'pedagio';
  if (/\b(alimentacao|almoco|almocei|lanche|janta|jantar|cafe|comida)\b/.test(t)) return 'alimentacao';
  if (/\bseguro\b/.test(t)) return 'seguro';
  if (/\b(documentacao|ipva|licenciamento|multa)\b/.test(t)) return 'documentacao';
  if (/\b(manutencao|mecanico|oficina|conserto|revisao)\b/.test(t)) return 'manutencao';
  return undefined;
}

function extractPayment(t: string): PaymentMethod | undefined {
  if (/\bpix\b/.test(t)) return 'pix';
  if (/\bdinheiro|\bespecie\b/.test(t)) return 'dinheiro';
  if (/\bdebito\b/.test(t)) return 'debito';
  if (/\bcredito\b/.test(t)) return 'credito';
  return undefined;
}

const NAME_STOP =
  '(?:para|pra|pro|no|na|nos|nas|em|amanha|hoje|depois|as|das|a partir|com|por|dia|segunda|terca|quarta|quinta|sexta|sabado|domingo|de manha|que|indo|saindo|ate)';

function extractName(folded: string, original: string, intent: Intent): string | undefined {
  const verbs =
    intent === 'cancelar_reserva'
      ? '(?:cancele|cancela|cancelar|cancelem)\\s+(?:a\\s+|o\\s+)?(?:reserva|passagem|viagem|lugar)\\s+(?:de|da|do)'
      : '(?:agende|agenda|agendar|reserve|reserva|reservar|marque|marca|marcar|coloque|coloca|colocar|bota|bote|botar|inclua|inclui|incluir|adicione|adiciona|adicionar)';
  const re = new RegExp(`\\b${verbs}\\s+(?:a\\s+|o\\s+)?(.+?)(?=\\s+${NAME_STOP}\\b|,|\\.|\\?|!|$)`);
  const m = re.exec(folded);
  if (!m) return undefined;
  const start = m.index + m[0].length - m[1].length;
  const raw = original.slice(start, start + m[1].length).trim();
  if (!raw || /^(uma?|nova|novo|viagem|frete|passageiros?|reserva|lugar|banco)\b/i.test(fold(raw))) return undefined;
  return titleCase(raw);
}

const DEST_STOP = '(?=,|\\.|\\?|!|\\s+(?:por|as|amanha|hoje|no banco|na viagem|pagando|pago|em dinheiro|no pix|via pix|dia|cobrando|valor)\\b|$)';
const DATE_WORD = /^(amanha|hoje|depois|ontem|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia|as|o dia|a viagem)\b/;

function extractDestination(folded: string, original: string): string | undefined {
  const patterns = [
    new RegExp(`\\bcom destino (?:ao|a|para o|para a|para|pro|pra)?\\s*(.+?)${DEST_STOP}`),
    new RegExp(`\\bdestino(?: e| ao| a| para)?\\s+(.+?)${DEST_STOP}`),
    new RegExp(`\\b(?:indo|vai|vou|levar|levando)\\s+(?:para|pra|pro|ate)\\s+(?:o |a )?(.+?)${DEST_STOP}`),
    new RegExp(`\\b(?:para|pra|pro|ate)\\s+(?:o |a |os |as )?(.+?)${DEST_STOP}`),
  ];
  for (const re of patterns) {
    const g = new RegExp(re.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(folded))) {
      const val = m[1].trim();
      if (!val || DATE_WORD.test(val) || /^\d/.test(val)) continue;
      const start = m.index + m[0].length - m[1].length;
      const raw = original.slice(start, start + m[1].length).trim();
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    }
  }
  return undefined;
}

const REQUIRED: Partial<Record<Intent, (keyof CommandEntities)[]>> = {
  criar_reserva: ['name', 'date', 'time', 'seat'],
  cancelar_reserva: ['name'],
  registrar_frete: ['amountCents', 'destination', 'date'],
  registrar_km: ['km'],
  registrar_despesa: ['amountCents', 'category'],
};

export function parseCommand(text: string, today: string = todayISO()): ParsedCommand {
  const folded = fold(text);
  const t = wordsToDigits(folded).replace(/\s+/g, ' ').trim();
  const intent = detectIntent(t);
  const e: CommandEntities = {};

  const date = extractDate(t, today);
  const time = extractTime(t);
  const amount = extractAmount(t);
  if (date) e.date = date;
  if (time) e.time = time;

  switch (intent) {
    case 'criar_reserva':
    case 'cancelar_reserva': {
      e.name = extractName(folded, text, intent);
      if (intent === 'criar_reserva') {
        e.destination = extractDestination(folded, text);
        e.seat = extractSeat(t);
        e.amountCents = amount;
        e.paymentMethod = extractPayment(t);
      }
      break;
    }
    case 'consultar_vagas':
    case 'listar_passageiros':
    case 'abrir_rota':
      break;
    case 'registrar_frete':
      e.amountCents = amount;
      e.destination = extractDestination(folded, text);
      e.date = e.date ?? today;
      e.paymentMethod = extractPayment(t);
      break;
    case 'registrar_abastecimento':
      e.amountCents = amount;
      e.liters = extractLiters(t);
      e.date = e.date ?? today;
      e.paymentMethod = extractPayment(t);
      break;
    case 'registrar_km':
      e.km = extractKm(t);
      e.date = e.date ?? today;
      break;
    case 'registrar_despesa':
      e.amountCents = amount;
      e.category = extractCategory(t);
      e.date = e.date ?? today;
      e.paymentMethod = extractPayment(t);
      break;
    case 'consultar_ganhos':
    case 'consultar_gastos':
      e.period = extractPeriod(t) ?? 'dia';
      if (intent === 'consultar_gastos') e.category = extractCategory(t);
      break;
    default:
      break;
  }

  for (const k of Object.keys(e) as (keyof CommandEntities)[]) if (e[k] === undefined) delete e[k];

  const missing = (REQUIRED[intent] ?? []).filter((k) => e[k] === undefined);
  if (intent === 'registrar_abastecimento' && e.amountCents === undefined && e.liters === undefined) missing.push('amountCents');
  return { intent, text, entities: e, missing };
}
