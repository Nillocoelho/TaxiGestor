import { useMemo, useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Icon } from '@/components/Icon';
import { SeatLegend, SeatMap, seatMapAspect, type SeatInfo } from '@/components/vehicle/SeatMap';
import {
  Between,
  Button,
  Card,
  Choice,
  ConfirmSheet,
  EmptyState,
  ErrorBox,
  Field,
  IconButton,
  KeyValue,
  ListItem,
  Loading,
  Notice,
  Pill,
  Row,
  Screen,
  SectionLabel,
  Sheet,
  Stack,
  T,
  Toggle,
  type Tone,
} from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { useToast } from '@/state/Toast';
import {
  cancelTrip,
  duplicateTrip,
  finishTrip,
  getTrip,
  listStops,
  listTrips,
  reorderStops,
  setSeatBlocked,
  setStopDone,
  startTrip,
  tripSeats,
  type SeatState,
} from '@/database/repositories/trips';
import { changeSeat, setReservationStatus, transferReservation } from '@/database/repositories/reservations';
import { registerPayment } from '@/database/repositories/finance';
import { listDeliveries } from '@/database/repositories/deliveries';
import { openSession } from '@/database/repositories/gps';
import { getActiveVehicle } from '@/database/repositories/vehicles';
import { currentPoint, pauseGps, resumeGps, startGps, stopGps } from '@/services/location';
import { recordBoardingLocation } from '@/database/repositories/customers';
import { addDays, formatLongDate, parseBRDate, relativeDayLabel, todayISO } from '@/domain/dates';
import { directionsUrl, searchUrl, splitRoute, telUrl, whatsappUrl } from '@/domain/maps';
import { centsToInput, formatBRL, parseMoney, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, paymentStatus, type PaymentMethod } from '@/domain/money';
import { newId } from '@/domain/ids';
import { SEAT_LABEL, type SeatKey } from '@/domain/vehicles';
import { DELIVERY_STATUS_LABEL, RESERVATION_STATUS_LABEL, STOP_KIND_LABEL, TRIP_STATUS_LABEL, type ReservationView, type Trip, type TripStatus } from '@/types/models';
import { space } from '@/theme/theme';

const STATUS_TONE: Record<TripStatus, Tone> = { agendada: 'green', em_andamento: 'blue', concluida: 'neutral', cancelada: 'red' };
const PAY_TONE = { pago: 'green', parcial: 'orange', pendente: 'red' } as const;
const PAY_LABEL = { pago: 'Pago', parcial: 'Pago em parte', pendente: 'Pendente' } as const;

type TripSheet = null | 'iniciar' | 'finalizar' | 'duplicar' | 'cancelar';

const open = (url: string | null) => {
  if (url) Linking.openURL(url).catch(() => undefined);
};

export default function TripDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors: c } = useApp();
  const { run, error, setError } = useAction();
  const toast = useToast();
  const today = todayISO();
  const [seat, setSeat] = useState<SeatKey | null>(null);
  const [tripSheet, setTripSheet] = useState<TripSheet>(null);
  const [km, setKm] = useState('');
  const [dupDate, setDupDate] = useState('');
  const [offerGps, setOfferGps] = useState(false);
  const [refund, setRefund] = useState(false);

  const q = useQuery(
    async (db) => {
      const trip = await getTrip(db, id);
      if (!trip) return null;
      const [seats, stops, deliveries, gps, vehicle] = await Promise.all([
        tripSeats(db, trip),
        listStops(db, trip.id),
        listDeliveries(db, { tripId: trip.id }),
        openSession(db),
        getActiveVehicle(db),
      ]);
      return { trip, seats, stops, deliveries, gps: gps && gps.tripId === trip.id ? gps : null, otherGps: gps && gps.tripId !== trip.id ? gps : null, vehicle };
    },
    [id],
  );

  if (q.loading && !q.data) {
    return (
      <Screen title="Viagem" back>
        <Loading />
      </Screen>
    );
  }
  const d = q.data;
  if (!d) {
    return (
      <Screen title="Viagem" back>
        <EmptyState title="Viagem não encontrada" />
      </Screen>
    );
  }
  const { trip, seats, stops, deliveries } = d;
  const open_ = trip.status === 'agendada' || trip.status === 'em_andamento';

  const seatInfo: Partial<Record<SeatKey, SeatInfo>> = {};
  for (const s of seats) {
    if (s.reservation) {
      const r = s.reservation;
      seatInfo[s.seatKey] = {
        state: r.status === 'embarcado' ? 'embarcado' : r.status === 'desembarcado' ? 'desembarcado' : 'reservado',
        label: (r.customerNickname ?? r.customerName).split(' ').filter((w) => !/^(dona|seu|sr|sra)$/i.test(w))[0] ?? r.customerName,
      };
    } else if (s.block) seatInfo[s.seatKey] = { state: 'bloqueado' };
    else seatInfo[s.seatKey] = { state: 'livre' };
  }
  const free = seats.filter((s) => !s.reservation && !s.block).length;

  const res = seats.map((s) => s.reservation).filter((r): r is ReservationView => !!r);
  const paidTotal = res.reduce((sum, r) => sum + r.paidCents, 0);
  const activeDeliveries = deliveries.filter((x) => x.status !== 'cancelado');
  const expected = res.reduce((a, r) => a + r.fareCents, 0) + activeDeliveries.reduce((a, x) => a + x.priceCents, 0);
  const received = res.reduce((a, r) => a + r.paidCents, 0) + activeDeliveries.reduce((a, x) => a + x.paidCents, 0);

  const pending = stops.filter((s) => s.status === 'pendente');
  const routeUrls = splitRoute(pending.map((s) => ({ address: s.address, lat: s.lat, lng: s.lng })));
  const movable = stops.filter((s) => s.kind !== 'destino');

  const move = (stopId: string, dir: -1 | 1) => {
    const ids = movable.map((s) => s.id);
    const i = ids.indexOf(stopId);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run((db) => reorderStops(db, trip.id, ids));
  };

  const closeTripSheet = () => {
    setTripSheet(null);
    setKm('');
    setError(null);
  };

  const doStart = async () => {
    const startKm = km.trim() ? Number(km.replace(/\D/g, '')) : null;
    const ok = await run((db) => startTrip(db, trip.id, startKm), 'Viagem iniciada');
    if (ok !== undefined) {
      closeTripSheet();
      setOfferGps(true);
    }
  };

  const doFinish = async () => {
    const endKm = km.trim() ? Number(km.replace(/\D/g, '')) : null;
    let gpsKm: number | null = null;
    const ok = await run(async (db) => {
      if (d.gps) gpsKm = await stopGps(db);
      await finishTrip(db, trip.id, endKm);
      return true;
    });
    if (ok) {
      closeTripSheet();
      toast(gpsKm != null ? `Viagem finalizada · GPS estimou ${String(gpsKm).replace('.', ',')} km` : 'Viagem finalizada');
    }
  };

  const doStartGps = async () => {
    if (!d.vehicle) return;
    const perm = await run((db) => startGps(db, d.vehicle!.id, trip.id));
    setOfferGps(false);
    if (perm === 'sem_permissao') setError('Sem permissão de localização. Libere nas configurações do Android ou registre o hodômetro.');
    else if (perm === 'sem_segundo_plano') toast('GPS ligado. Sem permissão em segundo plano, mantenha o app aberto.');
    else if (perm === 'ok') toast('GPS registrando a quilometragem');
  };

  return (
    <Screen
      title={`Viagem das ${trip.departureTime}`}
      subtitle={`${relativeDayLabel(trip.date, today)} · ${formatLongDate(trip.date)}`}
      back
      right={trip.status === 'agendada' ? <IconButton icon="edit" label="Editar viagem" onPress={() => router.push(`/viagem/editar?id=${trip.id}` as never)} /> : undefined}>
      <Card>
        <Between>
          <T v="big">{trip.departureTime}</T>
          <Pill label={TRIP_STATUS_LABEL[trip.status]} tone={STATUS_TONE[trip.status]} />
        </Between>
        <T v="bodyStrong">
          {trip.origin} → {trip.destination}
        </T>
        <T v="small">
          {formatLongDate(trip.date)}
          {trip.arrivalTime ? ` · chegada ${trip.arrivalTime}` : ''} · {trip.vehicle.nickname ?? `${trip.vehicle.brand} ${trip.vehicle.model}`}
        </T>
        {trip.notes ? <T v="small">{trip.notes}</T> : null}
      </Card>

      <ErrorBox message={error} />

      {offerGps ? (
        <Card>
          <T v="bodyStrong">Registrar a quilometragem pelo GPS?</T>
          <T v="small">O GPS fica ligado só durante esta viagem. Você pode pausar ou encerrar a qualquer momento.</T>
          <Row>
            <Button label="Agora não" kind="secondary" onPress={() => setOfferGps(false)} style={{ flex: 1 }} />
            <Button label="Ligar GPS" icon="gauge" onPress={doStartGps} style={{ flex: 1 }} />
          </Row>
        </Card>
      ) : null}

      {d.gps ? (
        <Card>
          <Between>
            <Row>
              <Icon name="gauge" color={c.blue} />
              <T v="bodyStrong">GPS {d.gps.status === 'ativa' ? 'registrando' : 'pausado'}</T>
            </Row>
            <T v="bodyStrong">{(d.gps.distanceM / 1000).toFixed(1).replace('.', ',')} km</T>
          </Between>
          {d.gps.status === 'ativa' ? (
            <Button label="Pausar GPS" icon="pause" kind="secondary" onPress={() => run((db) => pauseGps(db), 'GPS pausado')} />
          ) : (
            <Button label="Retomar GPS" icon="play" kind="secondary" onPress={() => run((db) => resumeGps(db), 'GPS retomado')} />
          )}
        </Card>
      ) : null}

      <Card>
        <Between>
          <T v="label">Toque num banco</T>
          <T v="small">
            {free} de {seats.length} livres
          </T>
        </Between>
        <View style={{ width: '100%', maxWidth: 260, alignSelf: 'center', aspectRatio: seatMapAspect(trip.seatLayout) }}>
          <SeatMap layout={trip.seatLayout} bodyType={trip.vehicle.bodyType} color={trip.vehicle.colorHex} seats={seatInfo} onSeatPress={open_ ? setSeat : undefined} />
        </View>
        <SeatLegend />
        {open_ ? <T v="small">Use o app com o carro parado.</T> : null}
      </Card>

      <Card>
        <Between>
          <T v="label">Itinerário</T>
          <T v="small">{pending.length} pendentes</T>
        </Between>
        {stops.length === 0 ? <T v="small">Sem paradas. Endereços de embarque e fretes entram aqui.</T> : null}
        {stops.map((s) => {
          const done = s.status === 'concluida';
          return (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 }}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done }}
                accessibilityLabel={`${STOP_KIND_LABEL[s.kind]}: ${s.address}`}
                onPress={() => open_ && run((db) => setStopDone(db, s.id, !done))}
                style={{ flex: 1, flexDirection: 'row', gap: space.sm, alignItems: 'center', minHeight: 44 }}>
                <Icon name={done ? 'check' : 'pin'} color={done ? c.green : c.ink2} size={20} />
                <View style={{ flex: 1 }}>
                  <T v="small" color={c.ink} style={{ fontWeight: '600' }}>
                    {STOP_KIND_LABEL[s.kind]}
                    {s.plannedTime ? ` · ${s.plannedTime}` : ''}
                  </T>
                  <T v="small" numberOfLines={2} style={done ? { textDecorationLine: 'line-through' } : undefined}>
                    {s.address}
                  </T>
                </View>
              </Pressable>
              {open_ && s.kind !== 'destino' ? (
                <Row gap={4}>
                  <IconButton icon="arrowUp" label="Subir parada" onPress={() => move(s.id, -1)} />
                  <IconButton icon="arrowDown" label="Descer parada" onPress={() => move(s.id, 1)} />
                </Row>
              ) : null}
            </View>
          );
        })}
        {open_ && pending.length ? (
          <Stack gap={space.sm}>
            <Button label="Navegar até a próxima parada" icon="pin" onPress={() => open(directionsUrl({ destination: pending[0], navigate: true }))} />
            {routeUrls.map((u, i) => (
              <Button key={u} kind="secondary" icon="route" label={routeUrls.length > 1 ? `Abrir trecho ${i + 1} no Google Maps` : 'Abrir rota no Google Maps'} onPress={() => open(u)} />
            ))}
          </Stack>
        ) : null}
      </Card>

      <SectionLabel right={open_ ? <Button label="Adicionar frete" kind="ghost" icon="plus" onPress={() => router.push(`/frete/editar?tripId=${trip.id}` as never)} /> : undefined}>
        Fretes nesta viagem
      </SectionLabel>
      {deliveries.length ? (
        <Card>
          {deliveries.map((x) => (
            <ListItem
              key={x.id}
              icon="box"
              title={x.description}
              subtitle={`${x.dropoffAddress} · ${formatBRL(x.priceCents)}`}
              right={<Pill label={DELIVERY_STATUS_LABEL[x.status]} tone={x.status === 'entregue' ? 'green' : x.status === 'cancelado' ? 'red' : 'orange'} />}
              onPress={() => router.push(`/frete/${x.id}` as never)}
            />
          ))}
        </Card>
      ) : (
        <T v="small">Nenhum frete nesta viagem.</T>
      )}

      <Card>
        <Between>
          <T>Previsto</T>
          <T v="bodyStrong">{formatBRL(expected)}</T>
        </Between>
        <Between>
          <T>Recebido</T>
          <T v="bodyStrong" color={c.green}>
            {formatBRL(received)}
          </T>
        </Between>
        <Between>
          <T>Falta receber</T>
          <T v="bodyStrong" color={expected - received > 0 ? c.orange : c.ink}>
            {formatBRL(Math.max(0, expected - received))}
          </T>
        </Between>
      </Card>

      {trip.status === 'agendada' ? (
        <Stack gap={space.sm}>
          {d.otherGps ? <Notice>Há outro registro de GPS aberto. Encerre-o antes de iniciar esta viagem.</Notice> : null}
          <Button label="Iniciar viagem" icon="play" onPress={() => setTripSheet('iniciar')} />
          <Row>
            <Button label="Duplicar" icon="copy" kind="secondary" onPress={() => { setDupDate(''); setTripSheet('duplicar'); }} style={{ flex: 1 }} />
            <Button label="Cancelar viagem" kind="danger" onPress={() => setTripSheet('cancelar')} style={{ flex: 1 }} />
          </Row>
        </Stack>
      ) : trip.status === 'em_andamento' ? (
        <Button label="Finalizar viagem" icon="check" onPress={() => setTripSheet('finalizar')} />
      ) : (
        <Row>
          <Button label="Duplicar viagem" icon="copy" kind="secondary" onPress={() => { setDupDate(''); setTripSheet('duplicar'); }} style={{ flex: 1 }} />
        </Row>
      )}
      {trip.startKm != null || trip.endKm != null ? (
        <T v="small">
          Hodômetro: {trip.startKm ?? '—'} → {trip.endKm ?? '—'} km
        </T>
      ) : null}

      {seat ? <SeatSheet trip={trip} seats={seats} seatKey={seat} onClose={() => setSeat(null)} /> : null}

      <Sheet visible={tripSheet === 'iniciar'} onClose={closeTripSheet} title="Iniciar viagem">
        <Field label="Hodômetro inicial (opcional)" value={km} onChangeText={setKm} keyboardType="number-pad" placeholder="Ex.: 58230" hint="Com o hodômetro, a quilometragem fica confirmada." />
        <ErrorBox message={error} />
        <Button label="Iniciar" icon="play" onPress={doStart} />
      </Sheet>

      <Sheet visible={tripSheet === 'finalizar'} onClose={closeTripSheet} title="Finalizar viagem">
        {d.gps ? <Notice tone="blue">O GPS será encerrado e a estimativa guardada. Se informar o hodômetro, vale o hodômetro.</Notice> : null}
        <Field label="Hodômetro final (opcional)" value={km} onChangeText={setKm} keyboardType="number-pad" placeholder={trip.startKm != null ? `Maior que ${trip.startKm}` : 'Ex.: 58410'} />
        <T v="small">Passageiros embarcados serão marcados como desembarcados.</T>
        <ErrorBox message={error} />
        <Button label="Finalizar" icon="check" onPress={doFinish} />
      </Sheet>

      <Sheet visible={tripSheet === 'duplicar'} onClose={closeTripSheet} title="Duplicar viagem">
        <T v="small">Copia horário e trajeto, sem passageiros.</T>
        <Choice
          options={[
            { value: addDays(today, 1), label: 'Amanhã' },
            { value: addDays(today, 2), label: 'Depois de amanhã' },
            { value: addDays(trip.date, 7), label: 'Mesmo dia semana que vem' },
          ]}
          value={parseBRDate(dupDate) ?? null}
          onChange={(v) => setDupDate(v.split('-').reverse().join('/'))}
        />
        <Field label="Data" value={dupDate} onChangeText={setDupDate} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
        <ErrorBox message={error} />
        <Button
          label="Duplicar"
          icon="copy"
          onPress={async () => {
            const iso = parseBRDate(dupDate);
            if (!iso) return setError('Informe uma data válida');
            const newTrip = await run((db) => duplicateTrip(db, trip.id, iso), 'Viagem duplicada');
            if (newTrip) {
              closeTripSheet();
              router.replace(`/viagem/${newTrip}` as never);
            }
          }}
        />
      </Sheet>

      <ConfirmSheet
        visible={tripSheet === 'cancelar'}
        title="Cancelar viagem?"
        message={`As ${res.length} reserva(s) desta viagem serão canceladas.${
          paidTotal > 0
            ? refund
              ? ` Os pagamentos recebidos (${formatBRL(paidTotal)}) serão estornados.`
              : ` Os pagamentos recebidos (${formatBRL(paidTotal)}) continuam como receita.`
            : ''
        }`}
        confirmLabel="Cancelar viagem"
        onCancel={closeTripSheet}
        onConfirm={async () => {
          const ok = await run((db) => cancelTrip(db, trip.id, { reversePayments: refund }), refund ? 'Viagem cancelada e pagamentos estornados' : 'Viagem cancelada');
          if (ok !== undefined) closeTripSheet();
        }}>
        {paidTotal > 0 ? (
          <Toggle label="Devolvi o dinheiro aos passageiros" hint="Estorna os pagamentos desta viagem no financeiro" value={refund} onChange={setRefund} />
        ) : null}
      </ConfirmSheet>
    </Screen>
  );
}

type Mode = 'main' | 'pagar' | 'trocar' | 'transferir' | 'cancelar' | 'bloquear';

function SeatSheet({ trip, seats, seatKey, onClose }: { trip: Trip; seats: SeatState[]; seatKey: SeatKey; onClose: () => void }) {
  const { run, error } = useAction();
  const s = seats.find((x) => x.seatKey === seatKey)!;
  const r = s.reservation;
  const [mode, setMode] = useState<Mode>('main');
  const remaining = r ? Math.max(0, r.fareCents - r.paidCents) : 0;
  const [amount, setAmount] = useState(centsToInput(remaining));
  const [method, setMethod] = useState<PaymentMethod>(r?.paymentMethod ?? 'pix');
  const [reason, setReason] = useState('');
  const [toTrip, setToTrip] = useState<string | null>(null);
  const payKey = useMemo(() => newId(), []);
  const freeSeats = seats.filter((x) => !x.reservation && !x.block).map((x) => x.seatKey);

  const others = useQuery(
    async (db) => {
      if (mode !== 'transferir') return [];
      const trips = (await listTrips(db, { from: todayISO(), status: ['agendada'] })).filter((t) => t.id !== trip.id);
      const out: { trip: Trip; free: SeatKey[] }[] = [];
      for (const t of trips.slice(0, 20)) {
        const ss = await tripSeats(db, t);
        out.push({ trip: t, free: ss.filter((x) => !x.reservation && !x.block).map((x) => x.seatKey) });
      }
      return out.filter((o) => o.free.length);
    },
    [mode],
  );

  const act = async (fn: Parameters<typeof run>[0], msg: string) => {
    const ok = await run(fn, msg);
    if (ok !== undefined) onClose();
  };

  let body: ReactNode;
  if (!r && !s.block) {
    body =
      mode === 'bloquear' ? (
        <>
          <Field label="Motivo (opcional)" value={reason} onChangeText={setReason} placeholder="Ex.: encomenda grande" />
          <Button label="Bloquear banco" onPress={() => act((db) => setSeatBlocked(db, trip.id, seatKey, true, reason), 'Banco bloqueado')} />
        </>
      ) : (
        <>
          <T v="small">Banco livre nesta viagem.</T>
          <Row>
            <Button label="Bloquear" kind="secondary" onPress={() => setMode('bloquear')} style={{ flex: 1 }} />
            <Button
              label="Reservar"
              onPress={() => {
                onClose();
                router.push(`/reserva/editar?tripId=${trip.id}&seat=${seatKey}` as never);
              }}
              style={{ flex: 1 }}
            />
          </Row>
        </>
      );
  } else if (s.block) {
    body = (
      <>
        <T>{s.block.reason ?? 'Bloqueado pelo motorista'}</T>
        <Button label="Liberar banco" kind="secondary" onPress={() => act((db) => setSeatBlocked(db, trip.id, seatKey, false), 'Banco liberado')} />
      </>
    );
  } else if (r) {
    const pst = paymentStatus(r.fareCents, r.paidCents);
    const phone = r.customerPhone;
    if (mode === 'pagar') {
      body = (
        <>
          <T v="small">Falta receber {formatBRL(remaining)}</T>
          <Field label="Valor recebido (R$)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
          <Choice label="Forma de pagamento" options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))} value={method} onChange={setMethod} />
          <Button
            label="Registrar pagamento"
            icon="money"
            onPress={() => {
              const cents = parseMoney(amount);
              return act((db) => registerPayment(db, { reservationId: r.id, amountCents: cents ?? 0, method, idempotencyKey: payKey }), 'Pagamento registrado');
            }}
          />
        </>
      );
    } else if (mode === 'trocar') {
      body = freeSeats.length ? (
        <>
          <T v="small">Escolha o novo banco</T>
          {freeSeats.map((k) => (
            <ListItem key={k} title={SEAT_LABEL[k]} onPress={() => act((db) => changeSeat(db, r.id, k), 'Banco trocado')} />
          ))}
        </>
      ) : (
        <T>Não há outro banco livre nesta viagem.</T>
      );
    } else if (mode === 'transferir') {
      const chosen = others.data?.find((o) => o.trip.id === toTrip);
      body = others.loading && !others.data ? (
        <Loading />
      ) : !others.data?.length ? (
        <T>Nenhuma outra viagem agendada com vaga.</T>
      ) : chosen ? (
        <>
          <T v="small">
            {relativeDayLabel(chosen.trip.date)} {chosen.trip.departureTime} → {chosen.trip.destination}. Escolha o banco:
          </T>
          {chosen.free.map((k) => (
            <ListItem key={k} title={SEAT_LABEL[k]} onPress={() => act((db) => transferReservation(db, r.id, chosen.trip.id, k), 'Reserva transferida')} />
          ))}
          <Button label="Escolher outra viagem" kind="ghost" onPress={() => setToTrip(null)} />
        </>
      ) : (
        <>
          <T v="small">Para qual viagem?</T>
          {others.data.map((o) => (
            <ListItem
              key={o.trip.id}
              title={`${relativeDayLabel(o.trip.date)} · ${o.trip.departureTime}`}
              subtitle={`${o.trip.origin} → ${o.trip.destination} · ${o.free.length} vaga(s)`}
              onPress={() => setToTrip(o.trip.id)}
            />
          ))}
        </>
      );
    } else if (mode === 'cancelar') {
      body = (
        <>
          <T>Cancelar a reserva de {r.customerNickname ?? r.customerName}? O banco volta a ficar livre e o histórico do cliente é mantido.</T>
          <Row>
            <Button label="Voltar" kind="secondary" onPress={() => setMode('main')} style={{ flex: 1 }} />
            <Button label="Cancelar reserva" kind="danger" onPress={() => act((db) => setReservationStatus(db, r.id, 'cancelado'), 'Reserva cancelada')} style={{ flex: 1 }} />
          </Row>
        </>
      );
    } else {
      body = (
        <>
          <KeyValue
            items={[
              ['Passageiro', r.customerNickname && r.customerNickname !== r.customerName ? `${r.customerName} (${r.customerNickname})` : r.customerName],
              ['Telefone', phone ?? 'Não informado'],
              ['Embarque', r.pickupAddress ?? '—'],
              ['Desembarque', r.dropoffAddress ?? '—'],
              ['Horário', r.pickupTime ?? trip.departureTime],
              ['Valor', `${formatBRL(r.fareCents)}${r.paymentMethod ? ` · ${PAYMENT_METHOD_LABEL[r.paymentMethod]}` : ''}`],
              ['Pagamento', <Pill key="p" label={`${PAY_LABEL[pst]}${pst === 'parcial' ? ` (${formatBRL(r.paidCents)})` : ''}`} tone={PAY_TONE[pst]} />],
            ]}
          />
          {r.notes ? <T v="small">{r.notes}</T> : null}
          {r.status === 'reservado' ? (
            <Button
              label="Confirmar embarque"
              icon="check"
              onPress={() =>
                act(async (db) => {
                  await setReservationStatus(db, r.id, 'embarcado');
                  // Remember where the passenger actually boarded. Best effort and not awaited,
                  // so the button never waits for the GPS.
                  void currentPoint()
                    .then((point) => (point ? recordBoardingLocation(db, r.id, point.lat, point.lng) : undefined))
                    .catch(() => undefined);
                }, `${r.customerNickname ?? r.customerName} embarcou`)
              }
            />
          ) : r.status === 'embarcado' ? (
            <Button label="Confirmar desembarque" icon="check" onPress={() => act((db) => setReservationStatus(db, r.id, 'desembarcado'), `${r.customerNickname ?? r.customerName} desembarcou`)} />
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {remaining > 0 ? <Button label="Registrar pagamento" kind="secondary" onPress={() => setMode('pagar')} style={{ flexBasis: '47%', flexGrow: 1 }} /> : null}
            <Button
              label="Editar"
              kind="secondary"
              onPress={() => {
                onClose();
                router.push(`/reserva/editar?id=${r.id}` as never);
              }}
              style={{ flexBasis: '47%', flexGrow: 1 }}
            />
            <Button label="Trocar banco" kind="secondary" onPress={() => setMode('trocar')} style={{ flexBasis: '47%', flexGrow: 1 }} />
            {r.status === 'reservado' && trip.status === 'agendada' ? (
              <Button label="Transferir" kind="secondary" onPress={() => setMode('transferir')} style={{ flexBasis: '47%', flexGrow: 1 }} />
            ) : null}
            {r.pickupAddress ? (
              <Button label="Embarque no Maps" kind="secondary" icon="pin" onPress={() => open(searchUrl({ address: r.pickupAddress! }))} style={{ flexBasis: '47%', flexGrow: 1 }} />
            ) : null}
            {phone && whatsappUrl(phone) ? (
              <Button label="WhatsApp" kind="secondary" icon="chat" onPress={() => open(whatsappUrl(phone))} style={{ flexBasis: '47%', flexGrow: 1 }} />
            ) : null}
            {phone && telUrl(phone) ? (
              <Button label="Ligar" kind="secondary" icon="phone" onPress={() => open(telUrl(phone))} style={{ flexBasis: '47%', flexGrow: 1 }} />
            ) : null}
            {r.status === 'reservado' ? <Button label="Cancelar reserva" kind="danger" onPress={() => setMode('cancelar')} style={{ flexBasis: '47%', flexGrow: 1 }} /> : null}
          </View>
        </>
      );
    }
  }

  const stateLabel = r ? RESERVATION_STATUS_LABEL[r.status] : s.block ? 'Bloqueado' : 'Livre';
  const tone: Tone = r ? (r.status === 'embarcado' ? 'blue' : r.status === 'desembarcado' ? 'neutral' : 'green') : s.block ? 'orange' : 'neutral';
  return (
    <Sheet visible onClose={onClose}>
      <Between>
        <T v="big" style={{ flex: 1 }}>
          {SEAT_LABEL[seatKey]}
        </T>
        <Pill label={stateLabel} tone={tone} />
      </Between>
      <ErrorBox message={error} />
      {body}
      {mode !== 'main' && mode !== 'cancelar' ? <Button label="Voltar" kind="ghost" onPress={() => setMode('main')} /> : null}
    </Sheet>
  );
}
