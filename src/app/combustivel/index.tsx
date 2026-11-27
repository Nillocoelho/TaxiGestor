import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Between, Button, Card, ConfirmSheet, EmptyState, ErrorBox, Kpi, KpiGrid, Loading, Notice, Pill, Screen, SectionLabel, T } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle, getVehicle } from '@/database/repositories/vehicles';
import { deleteFuel, listFuel, vehicleConsumption } from '@/database/repositories/vehicleCare';
import { financeSummary } from '@/database/repositories/finance';
import { estimatedRangeKm } from '@/domain/fuel';
import { formatShortDate, periodRange, todayISO } from '@/domain/dates';
import { formatBRL } from '@/domain/money';
import { FUEL_TYPE_LABEL, type FuelType } from '@/domain/vehicles';

export default function Combustivel() {
  const { colors: c } = useApp();
  const { run, error } = useAction();
  const [del, setDel] = useState<string | null>(null);
  const { vehicleId } = useLocalSearchParams<{ vehicleId?: string }>();
  const q = useQuery(async (db) => {
    // Archived cars open their own history from Minha Garagem; otherwise show the active car.
    const v = vehicleId ? await getVehicle(db, vehicleId) : await getActiveVehicle(db);
    if (!v) return null;
    const m = periodRange('mes', todayISO());
    const [records, cons, month] = await Promise.all([listFuel(db, v.id), vehicleConsumption(db, v.id), financeSummary(db, m.start, m.end, v.id)]);
    return { v, records, cons, monthFuel: month.expensesByCategory.find((x) => x.category === 'combustivel')?.cents ?? 0 };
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
            <Notice tone="blue">O registro de recargas elétricas virá em uma próxima versão. Por enquanto, registre aqui só o combustível.</Notice>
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
    </Screen>
  );
}
