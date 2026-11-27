import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Choice, EmptyState, IconButton, Loading, Pill, Screen, Segmented, SectionLabel, Stack, T, type Tone } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { listTrips, tripSeats } from '@/database/repositories/trips';
import { addDays, formatLongDate, parseISODate, periodRange, relativeDayLabel, timeToMinutes, todayISO, weekdayShort } from '@/domain/dates';
import { TRIP_STATUS_LABEL, type Trip, type TripStatus } from '@/types/models';
import { radius, space } from '@/theme/theme';

type View_ = 'dia' | 'semana' | 'mes' | 'historico';
type Filter = 'todas' | 'agendada' | 'concluida' | 'cancelada';

const STATUS_TONE: Record<TripStatus, Tone> = { agendada: 'green', em_andamento: 'blue', concluida: 'neutral', cancelada: 'red' };

interface TripRow {
  trip: Trip;
  occupied: boolean[];
  names: string[];
  conflict: boolean;
}

function overlaps(a: Trip, b: Trip) {
  const win = (t: Trip) => {
    const s = timeToMinutes(t.departureTime);
    const e = t.arrivalTime ? timeToMinutes(t.arrivalTime) : s + 90;
    return [s, e > s ? e : s + 90] as const;
  };
  const [as, ae] = win(a);
  const [bs, be] = win(b);
  return a.date === b.date && as < be && bs < ae;
}

export default function Agenda() {
  const { colors: c } = useApp();
  const today = todayISO();
  const [view, setView] = useState<View_>('dia');
  const [selected, setSelected] = useState(today);
  const [filter, setFilter] = useState<Filter>('todas');

  const q = useQuery(
    async (db) => {
      let from: string;
      let to: string;
      if (view === 'historico') {
        from = '2000-01-01';
        to = addDays(today, -1);
      } else {
        const r = periodRange(view, selected);
        from = r.start;
        to = r.end;
      }
      const status: TripStatus[] | undefined =
        filter === 'todas' ? undefined : filter === 'agendada' ? ['agendada', 'em_andamento'] : [filter];
      let trips = await listTrips(db, { from, to, status });
      if (view === 'historico') trips = trips.reverse().slice(0, 100);
      const active = trips.filter((t) => t.status === 'agendada' || t.status === 'em_andamento');
      const rows: TripRow[] = [];
      for (const t of trips) {
        const seats = await tripSeats(db, t);
        rows.push({
          trip: t,
          occupied: seats.map((s) => !!(s.reservation || s.block)),
          names: seats.filter((s) => s.reservation).map((s) => s.reservation!.customerNickname ?? s.reservation!.customerName),
          conflict: (t.status === 'agendada' || t.status === 'em_andamento') && active.some((o) => o.id !== t.id && overlaps(o, t)),
        });
      }
      return rows;
    },
    [view, selected, filter],
  );

  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const groups = new Map<string, TripRow[]>();
  for (const r of q.data ?? []) groups.set(r.trip.date, [...(groups.get(r.trip.date) ?? []), r]);

  const subtitle =
    view === 'historico'
      ? 'Viagens anteriores'
      : view === 'dia'
        ? formatLongDate(selected)
        : view === 'semana'
          ? `Semana de ${periodRange('semana', selected).start.split('-').reverse().slice(0, 2).join('/')}`
          : `${parseISODate(selected).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`;

  return (
    <Screen
      title="Agenda"
      subtitle={subtitle}
      right={<IconButton icon="plus" label="Nova viagem" tone="green" onPress={() => router.push(`/viagem/editar?date=${selected}` as never)} />}>
      <Segmented
        options={[
          { value: 'dia', label: 'Dia' },
          { value: 'semana', label: 'Semana' },
          { value: 'mes', label: 'Mês' },
          { value: 'historico', label: 'Histórico' },
        ]}
        value={view}
        onChange={setView}
      />
      {view !== 'historico' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {days.map((d) => {
            const on = d === selected;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={relativeDayLabel(d, today)}
                onPress={() => setSelected(d)}
                style={[styles.day, { backgroundColor: on ? c.green : c.surface, borderColor: on ? c.green : c.line }]}>
                <T v="tiny" color={on ? c.onGreen : c.ink2}>
                  {weekdayShort(d)}
                </T>
                <T v="big" color={on ? c.onGreen : c.ink}>
                  {String(parseISODate(d).getDate())}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <Choice
        options={[
          { value: 'todas', label: 'Todas' },
          { value: 'agendada', label: 'Agendadas' },
          { value: 'concluida', label: 'Concluídas' },
          { value: 'cancelada', label: 'Canceladas' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {q.loading && !q.data ? (
        <Loading />
      ) : groups.size === 0 ? (
        <EmptyState
          title="Nenhuma viagem neste período"
          text="Crie uma viagem para começar a reservar passageiros."
          action={view !== 'historico' ? <Button label="Nova viagem" icon="plus" onPress={() => router.push(`/viagem/editar?date=${selected}` as never)} /> : undefined}
        />
      ) : (
        [...groups.entries()].map(([date, rows]) => (
          <Stack key={date} gap={space.sm}>
            <SectionLabel>{`${relativeDayLabel(date, today)} · ${formatLongDate(date)}`}</SectionLabel>
            {rows.map((r) => (
              <TripCard key={r.trip.id} row={r} />
            ))}
          </Stack>
        ))
      )}
      {view !== 'historico' ? <Button label="Nova viagem" icon="plus" kind="secondary" onPress={() => router.push(`/viagem/editar?date=${selected}` as never)} /> : null}
    </Screen>
  );
}

function TripCard({ row }: { row: TripRow }) {
  const { colors: c } = useApp();
  const t = row.trip;
  return (
    <Card onPress={() => router.push(`/viagem/${t.id}` as never)} accessibilityLabel={`Viagem das ${t.departureTime} para ${t.destination}`} style={row.conflict ? { borderColor: c.orange } : undefined}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <T v="big" style={{ width: 62 }}>
          {t.departureTime}
        </T>
        <View style={{ flex: 1, gap: 4 }}>
          <T v="bodyStrong" numberOfLines={1}>
            {t.origin} → {t.destination}
          </T>
          <T v="small" numberOfLines={1}>
            {row.names.length ? row.names.join(', ') : 'Sem passageiros'}
          </T>
          <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={`${row.occupied.filter(Boolean).length} de ${row.occupied.length} lugares ocupados`}>
            {row.occupied.map((on, i) => (
              <View key={i} style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: on ? c.green : c.seatFree }} />
            ))}
          </View>
        </View>
        <View style={{ gap: 4, alignItems: 'flex-end' }}>
          <Pill label={TRIP_STATUS_LABEL[t.status]} tone={STATUS_TONE[t.status]} />
          {row.conflict ? <Pill label="Conflito" tone="orange" /> : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  day: { width: 52, borderWidth: 1, borderRadius: radius.sm + 2, paddingVertical: 6, alignItems: 'center' },
});
