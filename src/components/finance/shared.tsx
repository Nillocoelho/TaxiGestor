import { Linking, View } from 'react-native';
import { addDays, formatShortDate, parseBRDate, todayISO } from '@/domain/dates';
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, paymentStatus, type PaymentMethod } from '@/domain/money';
import { Choice, Field, Pill, type Tone } from '@/components/ui';
import { space } from '@/theme/theme';
import type { DeliveryStatus } from '@/types/models';
import { INCOME_CATEGORY_LABEL } from '@/database/repositories/finance';
import { EXPENSE_CATEGORY_LABEL, type ExpenseCategory } from '@/domain/voice/parser';

export const categoryLabel = (cat: string) => EXPENSE_CATEGORY_LABEL[cat as ExpenseCategory] ?? INCOME_CATEGORY_LABEL[cat] ?? cat;

export const DELIVERY_TONE: Record<DeliveryStatus, Tone> = {
  agendado: 'orange',
  aguardando_coleta: 'orange',
  coletado: 'blue',
  em_transporte: 'blue',
  entregue: 'green',
  cancelado: 'neutral',
};


/** Opens an external link (Maps, WhatsApp, phone). Failures are ignored: the address stays visible on screen. */
export function openUrl(url: string | null | undefined) {
  if (!url) return;
  Linking.openURL(url).catch(() => undefined);
}

export const PAYMENT_OPTIONS = PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }));

export function PaymentChoice({ value, onChange, label = 'Forma de pagamento' }: { value: PaymentMethod | null; onChange: (m: PaymentMethod) => void; label?: string }) {
  return <Choice label={label} options={PAYMENT_OPTIONS} value={value} onChange={onChange} />;
}

/** Date typed as dd/mm/aaaa with quick chips. `value` is the text the driver typed. */
export function DateField({
  label,
  value,
  onChange,
  error,
  quick = ['hoje', 'amanha'],
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  error?: string | null;
  quick?: ('ontem' | 'hoje' | 'amanha')[];
}) {
  const today = todayISO();
  const opts = quick.map((q) => {
    const iso = q === 'hoje' ? today : q === 'amanha' ? addDays(today, 1) : addDays(today, -1);
    return { value: formatShortDate(iso), label: q === 'hoje' ? 'Hoje' : q === 'amanha' ? 'Amanhã' : 'Ontem' };
  });
  return (
    <View style={{ gap: space.sm }}>
      <Field label={label} value={value} onChangeText={onChange} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" error={error} />
      <Choice options={opts} value={opts.find((o) => o.value === value)?.value ?? null} onChange={onChange} />
    </View>
  );
}

/** Parses a DateField value; returns ISO or null. */
export const dateFromInput = (s: string) => parseBRDate(s);

export function PaymentPill({ due, paid }: { due: number; paid: number }) {
  const st = paymentStatus(due, paid);
  const map: Record<string, [string, Tone]> = { pago: ['Pago', 'green'], parcial: ['Parcial', 'orange'], pendente: ['Pendente', 'red'] };
  const [label, tone] = map[st];
  return <Pill label={label} tone={tone} />;
}

/** Parses a number typed with comma or dot ("23,5"). */
export function parseDecimal(s: string): number | null {
  const t = s.trim().replace(/\./g, (m, i, all: string) => (all.includes(',') ? '' : m)).replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function parseIntOrNull(s: string): number | null {
  const t = s.replace(/\D/g, '');
  return t ? Number(t) : null;
}
