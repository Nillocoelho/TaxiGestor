import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Between, Button, Card, ConfirmSheet, EmptyState, ErrorBox, Loading, Notice, Pill, Screen, SectionLabel, T } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle, getVehicle } from '@/database/repositories/vehicles';
import { deleteMaintenance, listMaintenance, upcomingMaintenance } from '@/database/repositories/vehicleCare';
import { formatShortDate, todayISO } from '@/domain/dates';
import { formatBRL } from '@/domain/money';
import { MAINTENANCE_CATEGORY_LABEL, type MaintenanceCategory } from '@/types/models';

const catName = (c: string) => MAINTENANCE_CATEGORY_LABEL[c as MaintenanceCategory] ?? c;

export default function Manutencao() {
  const { colors: c } = useApp();
  const { run, error } = useAction();
  const [del, setDel] = useState<string | null>(null);
  const { vehicleId } = useLocalSearchParams<{ vehicleId?: string }>();
  const q = useQuery(async (db) => {
    // Archived cars open their own history from Minha Garagem; otherwise show the active car.
    const v = vehicleId ? await getVehicle(db, vehicleId) : await getActiveVehicle(db);
    if (!v) return null;
    const [history, upcoming] = await Promise.all([listMaintenance(db, v.id), upcomingMaintenance(db, v.id, v.currentKm, todayISO())]);
    return { v, history, upcoming };
  }, [vehicleId]);

  if (q.data === null) {
    return (
      <Screen title="Manutenção" back>
        <EmptyState title="Nenhum veículo ativo" />
      </Screen>
    );
  }
  const d = q.data;
  const total = d?.history.reduce((s, m) => s + m.costCents, 0) ?? 0;

  return (
    <Screen title="Manutenção" subtitle={d?.v.model} back footer={d?.v.status === 'arquivado' ? undefined : <Button label="Nova manutenção" icon="plus" onPress={() => router.push('/manutencao/nova')} />}>
      <ErrorBox message={q.error ?? error} />
      <Notice tone="blue">Use os intervalos do manual do seu carro. O app não inventa prazos.</Notice>
      {!d ? (
        <Loading />
      ) : (
        <>
          <SectionLabel>Próximas</SectionLabel>
          {d.upcoming.length === 0 ? (
            <Card>
              <T v="small">Nenhuma programada. Ao registrar uma manutenção, informe a próxima por data ou quilometragem.</T>
            </Card>
          ) : (
            d.upcoming.map((u) => (
              <Card key={u.record.id} style={u.overdue ? { borderColor: c.red } : undefined}>
                <Between>
                  <T v="bodyStrong">{catName(u.record.category)}</T>
                  {u.overdue ? <Pill label="Vencida" tone="red" /> : <Pill label="Programada" tone="neutral" />}
                </Between>
                <T v="small">
                  {[
                    u.kmLeft != null
                      ? u.kmLeft <= 0
                        ? `passou ${(-u.kmLeft).toLocaleString('pt-BR')} km`
                        : `faltam ${u.kmLeft.toLocaleString('pt-BR')} km (aos ${u.record.nextKm!.toLocaleString('pt-BR')} km)`
                      : null,
                    u.daysLeft != null
                      ? u.daysLeft < 0
                        ? `venceu em ${formatShortDate(u.record.nextDate!)}`
                        : `até ${formatShortDate(u.record.nextDate!)} (${u.daysLeft} dias)`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </T>
              </Card>
            ))
          )}

          <SectionLabel right={<T v="small">Total: {formatBRL(total)}</T>}>Histórico</SectionLabel>
          {d.history.length === 0 ? (
            <EmptyState title="Nenhuma manutenção registrada" text="O valor gasto também entra como despesa no financeiro." />
          ) : (
            d.history.map((m) => (
              <Card key={m.id}>
                <Between>
                  <T v="bodyStrong">{catName(m.category)}</T>
                  <T v="bodyStrong">{formatBRL(m.costCents)}</T>
                </Between>
                <T v="small">
                  {[formatShortDate(m.date), m.odometerKm != null ? `${m.odometerKm.toLocaleString('pt-BR')} km` : null, m.shop, m.description].filter(Boolean).join(' · ')}
                </T>
                <Between>
                  <T v="small">{m.notes ?? ''}</T>
                  <Button label="Excluir" kind="ghost" onPress={() => setDel(m.id)} />
                </Between>
              </Card>
            ))
          )}
        </>
      )}
      <ConfirmSheet
        visible={!!del}
        title="Excluir manutenção?"
        message="O registro sai do histórico e a despesa correspondente é estornada no financeiro."
        confirmLabel="Excluir"
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          const id = del!;
          setDel(null);
          await run((db) => deleteMaintenance(db, id), 'Manutenção excluída');
        }}
      />
    </Screen>
  );
}
