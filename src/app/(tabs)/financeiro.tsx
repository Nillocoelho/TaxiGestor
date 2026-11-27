import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import {
  Between,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  ErrorBox,
  Kpi,
  KpiGrid,
  ListItem,
  Loading,
  Screen,
  SectionLabel,
  Segmented,
  Sheet,
  Stack,
  T,
} from '@/components/ui';
import { BarChart, ShareBar } from '@/components/finance/BarChart';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { dailyReceived, financeSummary, listEntries, reverseEntry } from '@/database/repositories/finance';
import { categoryLabel } from '@/components/finance/shared';
import { pendingReservations } from '@/database/repositories/reservations';
import { addDays, daysBetween, formatShortDate, monthName, parseISODate, periodRange, relativeDayLabel, todayISO, weekdayShort, type Period } from '@/domain/dates';
import { formatBRL } from '@/domain/money';
import { space } from '@/theme/theme';

const PERIODS = [
  { value: 'dia', label: 'Dia' },
  { value: 'semana', label: 'Semana' },
  { value: 'mes', label: 'Mês' },
  { value: 'ano', label: 'Ano' },
] as const;

function periodTitle(p: Period, today: string) {
  const d = parseISODate(today);
  if (p === 'dia') return 'Hoje';
  if (p === 'semana') return 'Esta semana';
  if (p === 'mes') return `${monthName(d.getMonth() + 1).replace(/^./, (x) => x.toUpperCase())} de ${d.getFullYear()}`;
  return String(d.getFullYear());
}

export default function Financeiro() {
  const { colors: c } = useApp();
  const [period, setPeriod] = useState<Period>('mes');
  const [showPending, setShowPending] = useState(false);
  const [reverse, setReverse] = useState<string | null>(null);
  const { run, error } = useAction();
  const today = todayISO();
  const range = periodRange(period, today);

  const q = useQuery(
    async (db) => {
      // Chart: the period's days when it is short, otherwise the last 7 days.
      const chartFrom = period === 'semana' || period === 'mes' ? range.start : addDays(today, -6);
      const chartTo = period === 'semana' || period === 'mes' ? range.end : today;
      const [summary, chart, entries, pending] = await Promise.all([
        financeSummary(db, range.start, range.end),
        dailyReceived(db, chartFrom, chartTo),
        listEntries(db, range.start, range.end),
        pendingReservations(db),
      ]);
      return { summary, chart, entries, pending };
    },
    [period],
  );

  const d = q.data;
  const fuel = d?.summary.expensesByCategory.find((x) => x.category === 'combustivel')?.cents ?? 0;
  const chartWeek = d && d.chart.length <= 7;

  return (
    <Screen title="Financeiro" subtitle={periodTitle(period, today)}>
      <Segmented options={PERIODS} value={period} onChange={setPeriod} />
      <ErrorBox message={q.error ?? error} />
      {!d ? (
        <Loading />
      ) : (
        <>
          <Card>
            <T v="label">Saldo operacional</T>
            <T v="display" color={d.summary.operationalBalanceCents < 0 ? c.red : c.ink}>
              {formatBRL(d.summary.operationalBalanceCents)}
            </T>
            <T v="small">Recebido menos despesas registradas. Não é lucro líquido.</T>
          </Card>

          <KpiGrid>
            <Kpi label="Recebido" value={formatBRL(d.summary.receivedCents)} color={c.green} />
            <Kpi label="Despesas" value={formatBRL(d.summary.expensesCents)} color={c.orange} />
            <Kpi label="A receber" value={formatBRL(d.summary.pendingCents)} />
            <Kpi label="Previsto" value={formatBRL(d.summary.expectedCents)} />
            {d.summary.km > 0 ? <Kpi label="Receita por km" value={formatBRL(Math.round(d.summary.receivedCents / d.summary.km))} /> : null}
            {d.summary.km > 0 ? <Kpi label="Combustível por km" value={formatBRL(Math.round(fuel / d.summary.km))} /> : null}
          </KpiGrid>

          <Card>
            <T v="label">Recebido por dia (R$)</T>
            <BarChart
              data={d.chart.map((x) => ({
                label: chartWeek ? weekdayShort(x.date) : String(Number(x.date.slice(8))),
                value: x.cents / 100,
              }))}
              highlight={d.chart.findIndex((x) => x.date === today)}
            />
          </Card>

          <SectionLabel>Receitas</SectionLabel>
          <Card>
            {(
              [
                ['Passagens', d.summary.passengerRevenueCents],
                ['Fretes', d.summary.deliveryRevenueCents],
                ['Outras receitas', d.summary.otherRevenueCents],
              ] as const
            ).map(([label, cents]) => (
              <Stack key={label} gap={4}>
                <Between>
                  <T>{label}</T>
                  <T v="bodyStrong">{formatBRL(cents)}</T>
                </Between>
                <ShareBar ratio={d.summary.receivedCents ? cents / d.summary.receivedCents : 0} color={c.green} />
              </Stack>
            ))}
          </Card>

          <SectionLabel>Despesas por categoria</SectionLabel>
          <Card>
            {d.summary.expensesByCategory.length === 0 ? (
              <T v="small">Nenhuma despesa no período.</T>
            ) : (
              d.summary.expensesByCategory.map((x) => (
                <Stack key={x.category} gap={4}>
                  <Between>
                    <T>{categoryLabel(x.category)}</T>
                    <T v="bodyStrong">{formatBRL(x.cents)}</T>
                  </Between>
                  <ShareBar ratio={x.cents / d.summary.expensesByCategory[0].cents} color={c.orange} />
                </Stack>
              ))
            )}
          </Card>

          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label="Receita" icon="plus" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/lancamento?kind=receita')} />
            <Button label="Despesa" icon="plus" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/lancamento?kind=despesa')} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label={`Pendentes (${d.pending.length})`} kind="secondary" style={{ flex: 1 }} onPress={() => setShowPending(true)} />
            <Button label="Relatórios" icon="chart" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/relatorios')} />
          </View>

          <SectionLabel>Lançamentos do período</SectionLabel>
          <Card>
            {d.entries.length === 0 ? (
              <EmptyState title="Nenhum lançamento" text="Pagamentos, abastecimentos, manutenções e despesas aparecem aqui." />
            ) : (
              d.entries.slice(0, 40).map((e) => (
                <Between key={e.id} style={{ paddingVertical: 6 }}>
                  <View style={{ flex: 1 }}>
                    <T v="bodyStrong" numberOfLines={1}>
                      {e.description ?? categoryLabel(e.category)}
                    </T>
                    <T v="small">
                      {categoryLabel(e.category)} · {formatShortDate(e.date)}
                    </T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T v="bodyStrong" color={e.kind === 'receita' ? c.green : c.orange}>
                      {e.kind === 'receita' ? '+' : '−'} {formatBRL(e.amountCents)}
                    </T>
                  </View>
                  {e.sourceType == null ? <Button label="Estornar" kind="ghost" onPress={() => setReverse(e.id)} /> : null}
                </Between>
              ))
            )}
          </Card>
        </>
      )}

      <Sheet visible={showPending} onClose={() => setShowPending(false)} title="Passagens a receber">
        {!d?.pending.length ? (
          <T v="small">Nenhum passageiro com pagamento pendente.</T>
        ) : (
          d.pending.map((r) => (
            <ListItem
              key={r.id}
              title={`${r.customerName} · falta ${formatBRL(r.fareCents - r.paidCents)}`}
              subtitle={`${relativeDayLabel(r.tripDate, today)} ${r.tripTime} → ${r.tripDestination}${daysBetween(r.tripDate, today) > 0 ? ' · viagem já passou' : ''}`}
              onPress={() => {
                setShowPending(false);
                router.push(`/viagem/${r.tripId}`);
              }}
            />
          ))
        )}
      </Sheet>
      <ConfirmSheet
        visible={!!reverse}
        title="Estornar lançamento?"
        message="O valor sai dos totais. O lançamento continua no histórico como estornado."
        confirmLabel="Estornar"
        onCancel={() => setReverse(null)}
        onConfirm={async () => {
          const id = reverse!;
          setReverse(null);
          await run((db) => reverseEntry(db, id), 'Lançamento estornado');
        }}
      />
    </Screen>
  );
}
