import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';
import { CarPicture } from '@/components/vehicle/CarSide';
import { Between, Card, IconButton, Kpi, KpiGrid, Loading, Notice, Pill, Row, Screen, SectionLabel, Stack, T } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { getDriver } from '@/database/repositories/settings';
import { getActiveVehicle, vehicleTitle } from '@/database/repositories/vehicles';
import { nextTrip, tripSeats } from '@/database/repositories/trips';
import { financeSummary } from '@/database/repositories/finance';
import { listDeliveries, OPEN_DELIVERY_STATUSES } from '@/database/repositories/deliveries';
import { upcomingMaintenance } from '@/database/repositories/vehicleCare';
import { openSession } from '@/database/repositories/gps';
import { lastBackupDate } from '@/services/backup';
import { gpsWasInterrupted } from '@/services/location';
import { formatLongDate, relativeDayLabel, todayISO } from '@/domain/dates';
import { formatBRL } from '@/domain/money';
import { MAINTENANCE_CATEGORY_LABEL, TRIP_STATUS_LABEL, type MaintenanceCategory } from '@/types/models';
import { BODY_TYPE_LABEL, POWERTRAIN_LABEL } from '@/domain/vehicles';
import { radius, space } from '@/theme/theme';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export default function Home() {
  const { colors: c } = useApp();
  const today = todayISO();
  const q = useQuery(async (db) => {
    const [driver, vehicle, trip, fin, deliveries, gps, backup] = await Promise.all([
      getDriver(db),
      getActiveVehicle(db),
      nextTrip(db),
      financeSummary(db, today, today),
      listDeliveries(db, { status: OPEN_DELIVERY_STATUSES }),
      openSession(db),
      lastBackupDate(db),
    ]);
    const seats = trip ? await tripSeats(db, trip) : [];
    const maint = vehicle ? await upcomingMaintenance(db, vehicle.id, vehicle.currentKm, today) : [];
    const interrupted = gps ? await gpsWasInterrupted(db).catch(() => false) : false;
    const todayTrips = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM trips WHERE date = ? AND status IN ('agendada','em_andamento')", [today]);
    const backupDays = backup ? Math.floor((Date.now() - Date.parse(backup)) / 86_400_000) : null;
    return { driver, vehicle, trip, seats, fin, deliveries, gps, interrupted, backupDays, maint, todayTrips: todayTrips?.n ?? 0 };
  });

  const d = q.data;
  const firstName = d?.driver?.name.split(' ')[0] ?? '';
  return (
    <Screen
      title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
      subtitle={formatLongDate(today).replace(/^./, (x) => x.toUpperCase())}
      right={<IconButton icon="menu" label="Mais opções" onPress={() => router.push('/mais')} />}>
      {!d ? (
        <Loading />
      ) : (
        <>
          {d.vehicle ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir Minha Garagem"
              onPress={() => router.push('/garagem')}
              style={[styles.hero, { backgroundColor: c.graphite }]}>
              <Between>
                <View style={{ flex: 1 }}>
                  <T v="small" color={c.graphiteMuted}>
                    Veículo ativo
                  </T>
                  <T v="big" color={c.onGraphite} numberOfLines={1}>
                    {vehicleTitle(d.vehicle)}
                  </T>
                </View>
                <T v="small" color={c.graphiteMuted}>
                  Ver ›
                </T>
              </Between>
              <CarPicture photoUri={d.vehicle.photoUri} color={d.vehicle.colorHex} bodyType={d.vehicle.bodyType} width={270} />
              <Between>
                <T v="small" color={c.graphiteMuted}>
                  {d.vehicle.brand} · {BODY_TYPE_LABEL[d.vehicle.bodyType]} · {POWERTRAIN_LABEL[d.vehicle.powertrain]}
                </T>
                <T v="small" color={c.graphiteMuted}>
                  {d.vehicle.plate ?? 'Placa a informar'}
                </T>
              </Between>
            </Pressable>
          ) : null}

          {d.interrupted ? (
            <Card onPress={() => router.push('/quilometragem')}>
              <Notice>O Android parou o registro do GPS. Toque para conferir e corrigir a quilometragem.</Notice>
            </Card>
          ) : d.gps ? (
            <Card onPress={() => router.push('/quilometragem')}>
              <Between>
                <Row>
                  <Icon name="gauge" color={c.blue} />
                  <T v="bodyStrong">GPS {d.gps.status === 'ativa' ? 'registrando' : 'pausado'}</T>
                </Row>
                <T v="bodyStrong">{(d.gps.distanceM / 1000).toFixed(1).replace('.', ',')} km</T>
              </Between>
            </Card>
          ) : null}

          {d.trip ? (
            <Card onPress={() => router.push(`/viagem/${d.trip!.id}`)} accessibilityLabel="Abrir próxima viagem">
              <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
                <View style={{ width: 64 }}>
                  <T v="label">{d.trip.status === 'em_andamento' ? 'Agora' : relativeDayLabel(d.trip.date, today)}</T>
                  <T v="big">{d.trip.departureTime}</T>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <T v="bodyStrong" numberOfLines={1}>
                    {d.trip.origin} → {d.trip.destination}
                  </T>
                  <OccupancyBar seats={d.seats.map((s) => !!(s.reservation || s.block))} />
                  <T v="small">
                    {d.seats.filter((s) => s.reservation).length} reservados · {d.seats.filter((s) => !s.reservation && !s.block).length} vagas livres
                  </T>
                </View>
                {d.trip.status === 'em_andamento' ? <Pill label={TRIP_STATUS_LABEL.em_andamento} tone="blue" /> : <Icon name="chevron" color={c.ink2} />}
              </View>
            </Card>
          ) : (
            <Card onPress={() => router.push('/viagem/editar')}>
              <Between>
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong">Nenhuma viagem agendada</T>
                  <T v="small">Toque para criar a próxima viagem.</T>
                </View>
                <Icon name="plus" color={c.green} />
              </Between>
            </Card>
          )}

          <KpiGrid>
            <Kpi label="Recebido hoje" value={formatBRL(d.fin.receivedCents)} color={c.green} />
            <Kpi label="A receber hoje" value={formatBRL(d.fin.pendingCents)} />
            <Kpi label="Despesas hoje" value={formatBRL(d.fin.expensesCents)} color={c.orange} />
            <Kpi label="Saldo do dia" value={formatBRL(d.fin.operationalBalanceCents)} />
            <Kpi label="Viagens hoje" value={String(d.todayTrips)} />
            <Kpi label="Km hoje" value={`${d.fin.km.toLocaleString('pt-BR')} km`} />
          </KpiGrid>

          <View style={styles.quick}>
            <Quick icon="plus" label="Nova viagem" onPress={() => router.push('/viagem/editar')} />
            <Quick icon="user" label="Passageiro" onPress={() => router.push('/clientes/editar')} />
            <Quick icon="box" label="Frete" onPress={() => router.push('/frete/editar')} />
            <Quick icon="fuel" label="Abastecer" onPress={() => router.push('/combustivel/novo')} />
            <Quick icon="money" label="Despesa" onPress={() => router.push('/lancamento?kind=despesa')} />
            <Quick icon="route" label="Rota" onPress={() => (d.trip ? router.push(`/viagem/${d.trip.id}`) : router.push('/agenda'))} />
            <Quick icon="gauge" label="Km / GPS" onPress={() => router.push('/quilometragem')} />
            <Quick icon="mic" label="Voz" onPress={() => router.push('/voz')} />
          </View>

          <Alerts
            deliveries={d.deliveries.length}
            maint={d.maint.slice(0, 2).map((m) => ({
              id: m.record.id,
              text: `${MAINTENANCE_CATEGORY_LABEL[m.record.category as MaintenanceCategory] ?? 'Manutenção'} ${
                m.overdue ? 'vencida' : m.kmLeft != null ? `em ${m.kmLeft.toLocaleString('pt-BR')} km` : `em ${m.daysLeft} dias`
              }`,
              overdue: m.overdue,
            }))}
            backupDays={d.backupDays}
          />
        </>
      )}
    </Screen>
  );
}

function OccupancyBar({ seats }: { seats: boolean[] }) {
  const c = useApp().colors;
  return (
    <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={`${seats.filter(Boolean).length} de ${seats.length} lugares ocupados`}>
      {seats.map((on, i) => (
        <View key={i} style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: on ? c.green : c.seatFree }} />
      ))}
    </View>
  );
}

function Quick({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useApp().colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.qa, { backgroundColor: c.surface, borderColor: c.line, opacity: pressed ? 0.75 : 1 }]}>
      <Icon name={icon} color={c.green} />
      <T v="tiny" style={{ textAlign: 'center' }} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );
}

function Alerts({ deliveries, maint, backupDays: days }: { deliveries: number; maint: { id: string; text: string; overdue: boolean }[]; backupDays: number | null }) {
  const items: { key: string; text: string; pill: string; tone: 'orange' | 'red' | 'neutral'; go: () => void }[] = [];
  if (deliveries) items.push({ key: 'f', text: `${deliveries} frete(s) em aberto`, pill: 'Fretes', tone: 'orange', go: () => router.push('/fretes') });
  for (const m of maint) items.push({ key: m.id, text: m.text, pill: 'Manutenção', tone: m.overdue ? 'red' : 'neutral', go: () => router.push('/manutencao') });
  if (days == null || days >= 7) {
    items.push({ key: 'b', text: days == null ? 'Nenhum backup feito ainda' : `Último backup há ${days} dias`, pill: 'Fazer backup', tone: 'red', go: () => router.push('/backup') });
  }
  if (!items.length) return null;
  return (
    <Stack gap={space.sm}>
      <SectionLabel>Alertas</SectionLabel>
      <Card>
        {items.map((i) => (
          <Pressable key={i.key} onPress={i.go} accessibilityRole="button" style={{ paddingVertical: 6 }}>
            <Between>
              <T style={{ flex: 1 }}>{i.text}</T>
              <Pill label={i.pill} tone={i.tone} />
            </Between>
          </Pressable>
        ))}
      </Card>
    </Stack>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.lg + 2, padding: space.lg, gap: space.sm },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  qa: { width: '23%', flexGrow: 1, borderWidth: 1, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', gap: 4 },
});
