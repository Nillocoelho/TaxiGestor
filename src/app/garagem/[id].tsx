import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, EmptyState, KeyValue, Kpi, KpiGrid, Loading, Pill, Row, Screen, SectionLabel, T } from '@/components/ui';
import { CarPicture } from '@/components/vehicle/CarSide';
import { fmtKmL, fmtMoneyOrDash, loadVehicleMetrics } from '@/components/vehicle/vehicleMetrics';
import { useApp, useQuery } from '@/state/AppContext';
import { getVehicle, vehicleTitle } from '@/database/repositories/vehicles';
import { formatBRL } from '@/domain/money';
import { formatShortDate } from '@/domain/dates';
import { BODY_TYPE_LABEL, POWERTRAIN_LABEL, SEAT_LAYOUT_LABEL } from '@/domain/vehicles';

export default function VehicleDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useApp().colors;
  const q = useQuery(
    async (db) => {
      const v = await getVehicle(db, id);
      return v ? { v, m: await loadVehicleMetrics(db, v) } : null;
    },
    [id],
  );
  if (q.loading && !q.data) {
    return (
      <Screen title="Veículo" back>
        <Loading />
      </Screen>
    );
  }
  if (!q.data) {
    return (
      <Screen title="Veículo" back>
        <EmptyState title="Veículo não encontrado" />
      </Screen>
    );
  }
  const { v, m } = q.data;
  const s = m.stats;
  const endKm = v.finalKm ?? v.currentKm;
  return (
    <Screen title={vehicleTitle(v)} subtitle={v.status === 'ativo' ? 'Veículo ativo' : 'Veículo arquivado'} back>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="label">{v.brand}</T>
          <Pill label={v.status === 'ativo' ? 'Em uso' : 'Arquivado'} tone={v.status === 'ativo' ? 'green' : 'neutral'} />
        </Row>
        <CarPicture photoUri={v.photoUri} color={v.colorHex} bodyType={v.bodyType} width={290} />
        <KeyValue
          items={[
            ['Período', `${formatShortDate(v.startedAt)} a ${v.endedAt ? formatShortDate(v.endedAt) : 'hoje'}`],
            ['Meses de uso', String(s.months)],
            ['Km inicial', `${v.initialKm.toLocaleString('pt-BR')} km`],
            [v.status === 'ativo' ? 'Km atual' : 'Km final', `${endKm.toLocaleString('pt-BR')} km`],
            ['Km percorridos', `${s.kmDriven.toLocaleString('pt-BR')} km`],
            ['Placa', v.plate ?? '—'],
            ['Ano', v.year != null ? String(v.year) : '—'],
            ['Carroceria', BODY_TYPE_LABEL[v.bodyType]],
            ['Motorização', POWERTRAIN_LABEL[v.powertrain]],
            ['Lugares', SEAT_LAYOUT_LABEL[v.seatLayout]],
          ]}
        />
      </Card>

      <SectionLabel>Resultados</SectionLabel>
      <KpiGrid>
        <Kpi label="Recebido" value={formatBRL(s.revenueCents)} color={c.green} />
        <Kpi label="Saldo operacional" value={formatBRL(s.balanceCents)} />
        <Kpi label="Combustível" value={formatBRL(s.fuelCents)} color={c.orange} />
        <Kpi label="Manutenção" value={formatBRL(s.maintenanceCents)} color={c.orange} />
        <Kpi label="Outras despesas" value={formatBRL(s.otherExpensesCents)} color={c.orange} />
        <Kpi label="Litros" value={`${Math.round(s.fuelLiters).toLocaleString('pt-BR')} L`} />
        <Kpi label="Viagens" value={String(s.trips)} />
        <Kpi label="Passageiros" value={String(s.passengers)} />
        <Kpi label="Fretes entregues" value={String(s.deliveries)} />
        <Kpi label="Consumo médio" value={fmtKmL(m.kmPerLiter)} />
      </KpiGrid>

      <SectionLabel>Médias</SectionLabel>
      <KpiGrid>
        <Kpi label="Custo por km" value={fmtMoneyOrDash(m.costPerKmCents)} />
        <Kpi label="Receita por km" value={fmtMoneyOrDash(m.revenuePerKmCents)} />
        <Kpi label="Despesa por mês" value={formatBRL(m.monthlyExpenseCents)} />
        <Kpi label="Receita por mês" value={formatBRL(m.monthlyRevenueCents)} />
      </KpiGrid>
      <T v="small">Saldo operacional = recebido menos despesas registradas. Não é lucro líquido.</T>

      <Button label="Abastecimentos" icon="fuel" kind="secondary" onPress={() => router.push(`/combustivel?vehicleId=${v.id}` as never)} />
      <Button label="Manutenções" icon="wrench" kind="secondary" onPress={() => router.push(`/manutencao?vehicleId=${v.id}` as never)} />
      {v.status === 'ativo' ? <Button label="Editar dados" icon="edit" kind="ghost" onPress={() => router.push(`/garagem/veiculo?id=${v.id}` as never)} /> : null}
    </Screen>
  );
}
