import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Between, Button, Card, ConfirmSheet, EmptyState, ErrorBox, Kpi, KpiGrid, Loading, Notice, Pill, Screen, SectionLabel, T } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle, getVehicle } from '@/database/repositories/vehicles';
import { deleteCharge, deleteFuel, energyEfficiency, listCharges, listFuel, vehicleConsumption } from '@/database/repositories/vehicleCare';
import { financeSummary } from '@/database/repositories/finance';
import { estimatedRangeKm } from '@/domain/fuel';
import { formatShortDate, periodRange, todayISO } from '@/domain/dates';
import { formatBRL } from '@/domain/money';
import { FUEL_TYPE_LABEL, type FuelType } from '@/domain/vehicles';
import type { ChargeRecord } from '@/database/repositories/vehicleCare';

export default function Combustivel() {
  const { colors: c } = useApp();
  const { run, error } = useAction();
  const [del, setDel] = useState<string | null>(null);
  const [delCharge, setDelCharge] = useState<string | null>(null);
  const { vehicleId } = useLocalSearchParams<{ vehicleId?: string }>();
  const q = useQuery(async (db) => {
    // Archived cars open their own history from Minha Garagem; otherwise show the active car.
    const v = vehicleId ? await getVehicle(db, vehicleId) : await getActiveVehicle(db);
    if (!v) return null;
    const m = periodRange('mes', todayISO());
    const [records, cons, month, charges] = await Promise.all([
      listFuel(db, v.id),
      vehicleConsumption(db, v.id),
      financeSummary(db, m.start, m.end, v.id),
      listCharges(db, v.id),
    ]);
    return {
      v,
      records,
      cons,
      charges,
      monthFuel: month.expensesByCategory.find((x) => x.category === 'combustivel')?.cents ?? 0,
      monthEnergy: month.expensesByCategory.find((x) => x.category === 'energia')?.cents ?? 0,
    };
  }, [vehicleId]);

  if (q.data === null) {
    return (
      <Screen title="Combustível" back>
        <EmptyState title="Nenhum veículo ativo" text="Cadastre o carro para registrar abastecimentos." />
      </Screen>
    );
  }
  const d = q.data;
  const kml = d?.cons.kmPerLiter ?? null;
  const range = d ? estimatedRangeKm(kml, d.v.tankLiters) : null;

  return (
    <Screen title="Combustível" subtitle={d?.v.model} back footer={d?.v.status === 'arquivado' ? undefined : <Button label="Novo abastecimento" icon="plus" onPress={() => router.push('/combustivel/novo')} />}>
      <ErrorBox message={q.error ?? error} />
      {!d ? (
        <Loading />
      ) : (
        <>
          <Card>
            <T v="label">Consumo médio</T>
            {kml != null ? (
              <>
                <T v="display">{kml.toFixed(1).replace('.', ',')} km/L</T>
                <T v="small">
                  Calculado em {d.cons.km.toLocaleString('pt-BR')} km e {d.cons.liters.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} litros.
                </T>
              </>
            ) : (
              <T v="small">
                Ainda não há dados suficientes. Registre pelo menos dois abastecimentos com tanque cheio e o hodômetro anotado.
              </T>
            )}
          </Card>
          <KpiGrid>
            <Kpi label="Gasto no mês" value={formatBRL(d.monthFuel)} color={c.orange} />
            <Kpi label="Autonomia estimada" value={range != null ? `${range.toLocaleString('pt-BR')} km` : '—'} />
          </KpiGrid>
          {range == null && kml != null ? <T v="small">Informe a capacidade do tanque em Meu Veículo para ver a autonomia.</T> : null}
          {d.v.powertrain === 'hibrido' ? (
            <Notice tone="blue">Carro híbrido convencional: o consumo é medido em km/L, sem dados da bateria.</Notice>
          ) : d.v.powertrain === 'eletrico' || d.v.powertrain === 'hibrido_plugin' ? (
            <ChargesSection
              charges={d.charges}
              monthCents={d.monthEnergy}
              plugin={d.v.powertrain === 'hibrido_plugin'}
              archived={d.v.status === 'arquivado'}
              onDelete={setDelCharge}
            />
          ) : null}

          <SectionLabel>Abastecimentos</SectionLabel>
          {d.records.length === 0 ? (
            <EmptyState title="Nenhum abastecimento" text="Cada abastecimento também entra como despesa no financeiro." />
          ) : (
            d.records.map((r) => (
              <Card key={r.id}>
                <Between>
                  <T v="bodyStrong">{formatShortDate(r.date)}</T>
                  <T v="bodyStrong">{formatBRL(r.totalCents)}</T>
                </Between>
                <T v="small">
                  {[
                    r.liters != null ? `${r.liters.toLocaleString('pt-BR')} L` : null,
                    r.pricePerLiterCents != null ? `${formatBRL(r.pricePerLiterCents)}/L` : null,
                    r.odometerKm != null ? `${r.odometerKm.toLocaleString('pt-BR')} km` : null,
                    r.fuelType ? (FUEL_TYPE_LABEL[r.fuelType as FuelType] ?? r.fuelType) : null,
                    r.station,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </T>
                <Between>
                  <View>{r.fullTank ? <Pill label="Tanque cheio" tone="green" /> : <Pill label="Parcial" />}</View>
                  <Button label="Excluir" kind="ghost" onPress={() => setDel(r.id)} />
                </Between>
              </Card>
            ))
          )}
        </>
      )}
      <ConfirmSheet
        visible={!!del}
        title="Excluir abastecimento?"
        message="O registro sai do cálculo de consumo e a despesa correspondente é estornada no financeiro."
        confirmLabel="Excluir"
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          const id = del!;
          setDel(null);
          await run((db) => deleteFuel(db, id), 'Abastecimento excluído');
        }}
      />
      <ConfirmSheet
        visible={!!delCharge}
        title="Excluir recarga?"
        message="O registro sai do cálculo de km/kWh e a despesa correspondente é estornada no financeiro."
        confirmLabel="Excluir"
        onCancel={() => setDelCharge(null)}
        onConfirm={async () => {
          const id = delCharge!;
          setDelCharge(null);
          await run((db) => deleteCharge(db, id), 'Recarga excluída');
        }}
      />
    </Screen>
  );
}

function ChargesSection({
  charges,
  monthCents,
  plugin,
  archived,
  onDelete,
}: {
  charges: ChargeRecord[];
  monthCents: number;
  plugin: boolean;
  archived: boolean;
  onDelete: (id: string) => void;
}) {
  const eff = energyEfficiency(charges);
  const totalKwh = charges.reduce((s, c) => s + c.kwh, 0);
  const totalCents = charges.reduce((s, c) => s + c.totalCents, 0);
  return (
    <>
      <SectionLabel>Recargas elétricas</SectionLabel>
      <KpiGrid>
        <Kpi label="Eficiência" value={eff.kmPerKwh != null ? `${eff.kmPerKwh.toFixed(1).replace('.', ',')} km/kWh` : '—'} />
        <Kpi label="Recargas no mês" value={formatBRL(monthCents)} />
        <Kpi label="Preço médio" value={totalKwh > 0 && totalCents > 0 ? `${formatBRL(Math.round(totalCents / totalKwh))}/kWh` : '—'} />
        <Kpi label="Energia total" value={`${totalKwh.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kWh`} />
      </KpiGrid>
      {eff.kmPerKwh == null ? <T v="small">A eficiência aparece depois de duas recargas com hodômetro.</T> : null}
      {plugin ? (
        <Notice tone="blue">Híbrido plug-in: km/kWh é uma estimativa, porque parte dos km também usa combustível. Combustível e energia aparecem separados no financeiro.</Notice>
      ) : null}
      {!archived ? <Button label="Nova recarga" kind="secondary" icon="plus" onPress={() => router.push('/recarga/nova' as never)} /> : null}
      {charges.map((r) => (
        <Card key={r.id}>
          <Between>
            <T v="bodyStrong">{formatShortDate(r.date)}</T>
            <T v="bodyStrong">{r.totalCents ? formatBRL(r.totalCents) : 'Grátis'}</T>
          </Between>
          <T v="small">
            {[`${r.kwh.toLocaleString('pt-BR')} kWh`, r.odometerKm != null ? `${r.odometerKm.toLocaleString('pt-BR')} km` : null, r.notes].filter(Boolean).join(' · ')}
          </T>
          <Between>
            <View />
            <Button label="Excluir" kind="ghost" onPress={() => onDelete(r.id)} />
          </Between>
        </Card>
      ))}
    </>
  );
}
