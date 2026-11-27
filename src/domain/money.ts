/** Money is always stored and computed as integer cents (BRL). */
export type Cents = number;

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatBRL(cents: Cents): string {
  // Intl in Hermes may use a non-breaking space; normalise so tests and UI agree.
  return brlFormatter.format(cents / 100).replace(/ /g, ' ');
}

/**
 * Parses user-typed money: "40", "40,5", "R$ 1.234,56", "1234.56".
 * Returns null when the text is not a valid non-negative amount.
 */
export function parseMoney(input: string): Cents | null {
  let s = input.replace(/r\$|\s/gi, '');
  if (!s) return null;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, frac = ''] = s.split('.');
  return Number(int) * 100 + Number(frac.padEnd(2, '0'));
}

/** Formats cents for an editable input field ("40,00"). */
export function centsToInput(cents: Cents | null | undefined): string {
  if (cents == null) return '';
  const neg = cents < 0;
  const abs = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

export type PaymentStatus = 'pendente' | 'parcial' | 'pago';

export function paymentStatus(dueCents: Cents, paidCents: Cents): PaymentStatus {
  if (paidCents >= dueCents) return 'pago';
  return paidCents > 0 ? 'parcial' : 'pendente';
}

export const PAYMENT_METHODS = ['dinheiro', 'pix', 'credito', 'debito', 'outros'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  outros: 'Outros',
};
