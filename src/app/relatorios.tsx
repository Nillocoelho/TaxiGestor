import { useState } from 'react';
import { View } from 'react-native';
import { Between, Button, Card, Choice, ErrorBox, Field, Kpi, KpiGrid, Loading, Notice, Screen, SectionLabel, Segmented, Stack, T } from '@/components/ui';
import { ShareBar } from '@/components/finance/BarChart';
import { categoryLabel, dateFromInput } from '@/components/finance/shared';
import { useApp, useQuery } from '@/state/AppContext';
import { entriesCsv, financeSummary } from '@/database/repositories/finance';
import { listVehicles } from '@/database/repositories/vehicles';
import { shareTextFile } from '@/services/backup';
import { formatShortDate, periodRange, todayISO, type Period } from '@/domain/dates';
import { formatBRL } from '@/domain/money';
import { space } from '@/theme/theme';

type P = Period | 'custom';

export default function Relatorios() {
  const { colors: c, db } = useApp();
  const today = todayISO();
  const [period, setPeriod] = useState<P>('mes');
  const month = periodRange('mes', today);
  const [from, setFrom] = useState(formatShortDate(month.start));
  const [to, setTo] = useState(formatShortDate(month.end));
  const [vehicleId, setVehicleId] = useState('todos');
  const [exportError, setExportError] = useState<string | null>(null);

  const range =
    period === 'custom'
      ? (() => {
          const s = dateFromInput(from);
          const e = dateFromInput(to);
          return s && e && s <= e ? { start: s, end: e } : null;
        })()
      : periodRange(period, today);

  const vehicles = useQuery((db) => listVehicles(db));
  const q = useQuery(async (db) => (range ? financeSummary(db, range.start, range.end, vehicleId === 'todos' ? undefined : vehicleId) : null), [
    range?.start,
    range?.end,
    vehicleId,
  ]);
  const s = q.data;
  const fuel = s?.expensesByCategory.find((x) => x.category === 'combustivel')?.cents ?? 0;

  const exportCsv = async () => {
    if (!range) return;
    setExportError(null);
    try {
      const csv = await entriesCsv(db, range.start, range.end);
      await shareTextFile(`taxigestor-${range.start}-${range.end}.csv`, csv, 'text/csv');
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Não foi possível exportar');
    }
  };

  return (
    <Screen title="Relatórios" subtitle={range ? `${formatShortDate(range.start)} a ${formatShortDate(range.end)}` : 'Escolha o período'} back>
      <Segmented
        options={[
          { value: 'dia', label: 'Dia' },
          { value: 'semana', label: 'Semana' },
          { value: 'mes', label: 'Mês' },
          { value: 'ano', label: 'Ano' },
          { value: 'custom', label: 'Outro' },
        ]}
        value={period}
        onChange={setPeriod}
      />
      {period === 'custom' ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Field label="De" value={from} onChangeText={setFrom} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Até" value={to} onChangeText={setTo} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          </View>
        </View>
      ) : null}
      {period === 'custom' && !range ? <ErrorBox message="Período inválido. Confira as datas." /> : null}
      {vehicles.data && vehicles.data.length > 1 ? (
        <Choice
          label="Veículo"
          options={[{ value: 'todos', label: 'Todos' }, ...vehicles.data.map((v) => ({ value: v.id, label: `${v.model}${v.status === 'arquivado' ? ' (anterior)' : ''}` }))]}
          value={vehicleId}
          onChange={setVehicleId}
        />
      ) : null}
      <ErrorBox message={q.error ?? exportError} />

      {!s ? (
        range ? <Loading /> : null
      ) : (
        <>
          <Card>
            <T v="label">Saldo operacional</T>
            <T v="display" color={s.operationalBalanceCents < 0 ? c.red : c.ink}>
              {formatBRL(s.operationalBalanceCents)}
            </T>
          </Card>
          <KpiGrid>
            <Kpi label="Recebido" value={formatBRL(s.receivedCents)} color={c.green} />
            <Kpi label="Previsto" value={formatBRL(s.expectedCents)} />
            <Kpi label="Despesas" value={formatBRL(s.expensesCents)} color={c.orange} />
            <Kpi label="A receber" value={formatBRL(s.pendingCents)} />
            <Kpi label="Receita por km" value={s.km > 0 ? formatBRL(Math.round(s.receivedCents / s.km)) : '—'} />
            <Kpi label="Combustível por km" value={s.km > 0 ? formatBRL(Math.round(fuel / s.km)) : '—'} />
            <Kpi label="Receita por viagem" value={s.tripsDone > 0 ? formatBRL(Math.round(s.passengerRevenueCents / s.tripsDone)) : '—'} />
            <Kpi label="Viagens concluídas" value={String(s.tripsDone)} />
            <Kpi label="Passageiros" value={String(s.passengers)} />
            <Kpi label="Quilômetros" value={`${s.km.toLocaleString('pt-BR')} km`} />
          </KpiGrid>

          <SectionLabel>Receitas por tipo</SectionLabel>
          <Card>
            {(
              [
                ['Passagens', s.passengerRevenueCents],
                ['Fretes', s.deliveryRevenueCents],
                ['Outras receitas', s.otherRevenueCents],
              ] as const
            ).map(([label, cents]) => (
              <Stack key={label} gap={4}>
                <Between>
                  <T>{label}</T>
                  <T v="bodyStrong">{formatBRL(cents)}</T>
                </Between>
                <ShareBar ratio={s.receivedCents ? cents / s.receivedCents : 0} color={c.green} />
              </Stack>
            ))}
          </Card>

          <SectionLabel>Despesas por categoria</SectionLabel>
          <Card>
            {s.expensesByCategory.length === 0 ? (
              <T v="small">Nenhuma despesa no período.</T>
            ) : (
              s.expensesByCategory.map((x) => (
                <Stack key={x.category} gap={4}>
                  <Between>
                    <T>{categoryLabel(x.category)}</T>
                    <T v="bodyStrong">{formatBRL(x.cents)}</T>
                  </Between>
                  <ShareBar ratio={x.cents / s.expensesByCategory[0].cents} color={c.orange} />
                </Stack>
              ))
            )}
          </Card>

          <Notice tone="blue">
            Saldo operacional é o que entrou menos as despesas que você registrou. Não é lucro líquido: não inclui, por exemplo, a desvalorização do carro,
            impostos ou gastos que não foram lançados no app.
          </Notice>
          <Button label="Exportar CSV" icon="download" kind="secondary" onPress={exportCsv} disabled={!range} />
        </>
      )}
    </Screen>
  );
}
