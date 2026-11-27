import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, EmptyState, ErrorBox, KeyValue, Kpi, KpiGrid, ListItem, Loading, Pill, Row, Screen, SectionLabel, T } from '@/components/ui';
import { CarPicture } from '@/components/vehicle/CarSide';
import { ColorSwatches, draftFromVehicle } from '@/components/vehicle/VehicleForm';
import { fmtKmL, fmtMoneyOrDash, loadVehicleMetrics, type VehicleMetrics } from '@/components/vehicle/vehicleMetrics';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { listVehicles, setVehiclePhoto, updateVehicle, vehicleTitle } from '@/database/repositories/vehicles';
import { deletePhoto, pickPhoto } from '@/services/files';
import { formatBRL } from '@/domain/money';
import { formatShortDate } from '@/domain/dates';
import { BODY_TYPE_LABEL, FUEL_TYPE_LABEL, POWERTRAIN_LABEL, SEAT_LAYOUT_LABEL } from '@/domain/vehicles';
import type { Vehicle } from '@/types/models';
import { space } from '@/theme/theme';

export default function Garage() {
  const { colors: c } = useApp();
  const { run, error, setError } = useAction();
  const [busyPhoto, setBusyPhoto] = useState(false);
  const q = useQuery(async (db) => {
    const vehicles = await listVehicles(db);
    const metrics: Record<string, VehicleMetrics> = {};
    for (const v of vehicles) metrics[v.id] = await loadVehicleMetrics(db, v);
    return { active: vehicles.find((v) => v.status === 'ativo') ?? null, archived: vehicles.filter((v) => v.status === 'arquivado'), metrics };
  });

  const d = q.data;
  const v = d?.active;

  const changePhoto = async (src: 'camera' | 'galeria' | null) => {
    if (!v) return;
    setBusyPhoto(true);
    try {
      const rel = src ? await pickPhoto(src) : null;
      if (src && !rel) return;
      const old = v.photoUri;
      const ok = await run((db) => setVehiclePhoto(db, v.id, rel).then(() => true), rel ? 'Foto salva' : 'Foto removida');
      if (ok) deletePhoto(old);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível usar a foto');
    } finally {
      setBusyPhoto(false);
    }
  };

  const missing = (s: string | number | null) =>
    s == null || s === '' ? (
      <T v="bodyStrong" color={c.orange}>
        A informar
      </T>
    ) : (
      String(s)
    );

  return (
    <Screen title="Minha Garagem" subtitle={d ? `${d.archived.length + (v ? 1 : 0)} veículo(s)` : undefined} back>
      <ErrorBox message={error} />
      {!d ? (
        <Loading />
      ) : !v ? (
        <EmptyState title="Nenhum veículo ativo" text="Cadastre seu carro para começar." action={<Button label="Cadastrar" onPress={() => router.push('/onboarding')} />} />
      ) : (
        <>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="label">Veículo ativo</T>
              <Pill label="Em uso" tone="green" />
            </Row>
            <CarPicture photoUri={v.photoUri} color={v.colorHex} bodyType={v.bodyType} width={290} />
            <T v="big">{vehicleTitle(v)}</T>
            <KeyValue
              items={[
                ['Marca', v.brand],
                ['Modelo', v.model],
                ['Versão', v.version ?? '—'],
                ['Ano', missing(v.year)],
                ['Cor', missing(v.colorName)],
                ['Placa', missing(v.plate)],
                ['Carroceria', BODY_TYPE_LABEL[v.bodyType]],
                ['Motorização', POWERTRAIN_LABEL[v.powertrain]],
                ['Combustível', FUEL_TYPE_LABEL[v.fuelType]],
                ['Tanque', v.tankLiters != null ? `${String(v.tankLiters).replace('.', ',')} L` : '—'],
                ['Lugares', SEAT_LAYOUT_LABEL[v.seatLayout]],
                ['Hodômetro', `${v.currentKm.toLocaleString('pt-BR')} km`],
                ['Em uso desde', formatShortDate(v.startedAt)],
              ]}
            />
            <T v="label">Cor do carro no app</T>
            <ColorSwatches
              value={v.colorHex}
              onChange={(col) => run((db) => updateVehicle(db, v.id, { ...draftFromVehicle(v), colorHex: col.hex, colorName: col.name }), `Cor: ${col.name}`)}
            />
            <T v="label">Foto real</T>
            <Row>
              <Button label="Câmera" icon="camera" kind="secondary" loading={busyPhoto} onPress={() => changePhoto('camera')} style={{ flex: 1 }} />
              <Button label="Galeria" kind="secondary" loading={busyPhoto} onPress={() => changePhoto('galeria')} style={{ flex: 1 }} />
            </Row>
            {v.photoUri ? <Button label="Remover foto" kind="ghost" onPress={() => changePhoto(null)} /> : null}
            <Button label="Editar dados" icon="edit" kind="secondary" onPress={() => router.push(`/garagem/veiculo?id=${v.id}` as never)} />
          </Card>

          <SectionLabel>Números deste carro</SectionLabel>
          <Numbers m={d.metrics[v.id]} />
          <Button label="Ver histórico completo" kind="ghost" onPress={() => router.push(`/garagem/${v.id}` as never)} />

          <Button label="Substituir veículo" icon="swap" kind="secondary" onPress={() => router.push('/garagem/substituir')} />

          <SectionLabel>Veículos anteriores</SectionLabel>
          <Card>
            {d.archived.length === 0 ? (
              <EmptyState title="Nenhum ainda" text={`Quando o ${v.model} for substituído, ele fica guardado aqui com todo o histórico.`} />
            ) : (
              d.archived.map((a) => (
                <ListItem
                  key={a.id}
                  icon="car"
                  title={vehicleTitle(a)}
                  subtitle={`${formatShortDate(a.startedAt)} a ${a.endedAt ? formatShortDate(a.endedAt) : '—'} · ${formatBRL(d.metrics[a.id].stats.revenueCents)} recebidos`}
                  onPress={() => router.push(`/garagem/${a.id}` as never)}
                />
              ))
            )}
          </Card>

          {d.archived.length ? <Comparison vehicles={[v, ...d.archived]} metrics={d.metrics} /> : null}
        </>
      )}
    </Screen>
  );
}

function Numbers({ m }: { m: VehicleMetrics }) {
  const c = useApp().colors;
  return (
    <KpiGrid>
      <Kpi label="Km rodados" value={`${m.stats.kmDriven.toLocaleString('pt-BR')} km`} />
      <Kpi label="Consumo médio" value={fmtKmL(m.kmPerLiter)} />
      <Kpi label="Viagens" value={String(m.stats.trips)} />
      <Kpi label="Recebido" value={formatBRL(m.stats.revenueCents)} color={c.green} />
      <Kpi label="Saldo operacional" value={formatBRL(m.stats.balanceCents)} />
      <Kpi label="Custo por km" value={fmtMoneyOrDash(m.costPerKmCents)} />
    </KpiGrid>
  );
}

function Comparison({ vehicles, metrics }: { vehicles: Vehicle[]; metrics: Record<string, VehicleMetrics> }) {
  const c = useApp().colors;
  const rows: [string, (m: VehicleMetrics) => string][] = [
    ['Custo/km', (m) => fmtMoneyOrDash(m.costPerKmCents)],
    ['Receita/km', (m) => fmtMoneyOrDash(m.revenuePerKmCents)],
    ['Despesa/mês', (m) => formatBRL(m.monthlyExpenseCents)],
    ['Consumo', (m) => fmtKmL(m.kmPerLiter)],
  ];
  return (
    <>
      <SectionLabel>Comparação</SectionLabel>
      <Card>
        <T v="small">Compare por quilômetro, não por total, quando os períodos são diferentes.</T>
        <ScrollView horizontal>
          <View>
            <View style={styles.tr}>
              <View style={styles.th} />
              {vehicles.map((v) => (
                <View key={v.id} style={styles.td}>
                  <T v="tiny" numberOfLines={2}>
                    {v.nickname ?? v.model}
                    {v.status === 'ativo' ? ' (atual)' : ''}
                  </T>
                </View>
              ))}
            </View>
            {rows.map(([label, f]) => (
              <View key={label} style={[styles.tr, { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
                <View style={styles.th}>
                  <T v="small">{label}</T>
                </View>
                {vehicles.map((v) => (
                  <View key={v.id} style={styles.td}>
                    <T v="bodyStrong" style={{ fontSize: 14 }}>
                      {f(metrics[v.id])}
                    </T>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  tr: { flexDirection: 'row', paddingVertical: space.sm, alignItems: 'center' },
  th: { width: 100 },
  td: { width: 110, paddingHorizontal: 4 },
});
