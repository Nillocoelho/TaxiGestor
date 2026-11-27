import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Between, Button, Card, Choice, ErrorBox, Field, ListItem, Loading, Notice, Row, Screen, SectionLabel, Stack, T } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { createCustomer, customerAddresses, findDuplicates, listCustomers } from '@/database/repositories/customers';
import { createReservation, getReservation, updateReservation } from '@/database/repositories/reservations';
import { getTrip, tripSeats } from '@/database/repositories/trips';
import { parseTimeInput, relativeDayLabel } from '@/domain/dates';
import { centsToInput, parseMoney, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from '@/domain/money';
import { SEAT_LABEL, type SeatKey } from '@/domain/vehicles';
import type { Customer } from '@/types/models';
import { radius, space } from '@/theme/theme';

export default function EditReservation() {
  const params = useLocalSearchParams<{ id?: string; tripId?: string; seat?: string }>();
  const { colors: c } = useApp();
  const { run, error, setError } = useAction();

  const base = useQuery(
    async (db) => {
      const res = params.id ? await getReservation(db, params.id) : null;
      const tripId = res?.tripId ?? params.tripId;
      const trip = tripId ? await getTrip(db, tripId) : null;
      const seats = trip ? await tripSeats(db, trip) : [];
      const customer = res ? (await listCustomers(db, { includeArchived: true })).find((x) => x.id === res.customerId) ?? null : null;
      return { res, trip, seats, customer };
    },
    [params.id, params.tripId],
  );

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [dups, setDups] = useState<Customer[] | null>(null);
  const [seat, setSeat] = useState<SeatKey | null>((params.seat as SeatKey) ?? null);
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [time, setTime] = useState('');
  const [fare, setFare] = useState('');
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [notes, setNotes] = useState('');
  const [loaded, setLoaded] = useState(!params.id);

  useEffect(() => {
    const d = base.data;
    if (d?.res && !loaded) {
      setCustomer(d.customer);
      setSeat(d.res.seatKey);
      setPickup(d.res.pickupAddress ?? '');
      setDropoff(d.res.dropoffAddress ?? '');
      setTime(d.res.pickupTime ?? '');
      setFare(centsToInput(d.res.fareCents));
      setMethod(d.res.paymentMethod);
      setNotes(d.res.notes ?? '');
      setLoaded(true);
    }
  }, [base.data, loaded]);

  const results = useQuery((db) => (customer || creating ? Promise.resolve([]) : listCustomers(db, { search })), [search, customer, creating]);
  const addresses = useQuery((db) => (customer ? customerAddresses(db, customer.id) : Promise.resolve([])), [customer?.id]);

  const d = base.data;
  if (!d || (params.id && !loaded)) {
    return (
      <Screen title="Reserva" back>
        <Loading />
      </Screen>
    );
  }
  if (!d.trip) {
    return (
      <Screen title="Reserva" back>
        <Notice>Viagem não encontrada.</Notice>
      </Screen>
    );
  }
  const trip = d.trip;
  const seatOptions = d.seats.filter((s) => (!s.reservation && !s.block) || s.reservation?.id === params.id).map((s) => s.seatKey);

  const createNew = async (force = false) => {
    if (!newName.trim()) return setError('Informe o nome do passageiro');
    if (!force) {
      const found = await run((db) => findDuplicates(db, { name: newName, phone: newPhone }));
      if (found === undefined) return;
      if (found.length) return setDups(found);
    }
    const id = await run((db) => createCustomer(db, { name: newName, phone: newPhone }), 'Cliente cadastrado');
    if (id) {
      setCustomer({ id, name: newName.trim(), nickname: null, phone: newPhone.trim() || null, address: null, notes: null, archived: false, createdAt: '' });
      setCreating(false);
      setDups(null);
    }
  };

  const save = async () => {
    if (!customer) return setError('Escolha o passageiro');
    if (!seat) return setError('Escolha o banco');
    const fareCents = fare.trim() ? parseMoney(fare) : 0;
    if (fareCents == null) return setError('Valor da passagem inválido');
    const pickupTime = time.trim() ? parseTimeInput(time) : null;
    if (time.trim() && !pickupTime) return setError('Horário de embarque inválido');
    const input = { seatKey: seat, pickupAddress: pickup, dropoffAddress: dropoff, pickupTime, fareCents, paymentMethod: method, notes };
    const ok = params.id
      ? await run((db) => updateReservation(db, params.id!, input), 'Reserva atualizada')
      : await run((db) => createReservation(db, { ...input, tripId: trip.id, customerId: customer.id }), 'Reserva criada');
    if (ok !== undefined) router.back();
  };

  return (
    <Screen
      title={params.id ? 'Editar reserva' : 'Nova reserva'}
      subtitle={`${relativeDayLabel(trip.date)} ${trip.departureTime} → ${trip.destination}`}
      back
      footer={<Button label="Salvar reserva" icon="check" onPress={save} />}>
      <SectionLabel>Passageiro</SectionLabel>
      {customer ? (
        <Card>
          <Between>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{customer.name}</T>
              {customer.nickname || customer.phone ? <T v="small">{[customer.nickname, customer.phone].filter(Boolean).join(' · ')}</T> : null}
            </View>
            {!params.id ? <Button label="Trocar" kind="ghost" onPress={() => setCustomer(null)} /> : null}
          </Between>
        </Card>
      ) : creating ? (
        <Card>
          <Field label="Nome" value={newName} onChangeText={setNewName} autoCapitalize="words" autoFocus />
          <Field label="Telefone (opcional)" value={newPhone} onChangeText={setNewPhone} keyboardType="phone-pad" />
          {dups?.length ? (
            <Stack gap={space.sm}>
              <Notice>Já existe cliente parecido. Use o cadastro existente ou confirme um novo.</Notice>
              {dups.map((x) => (
                <ListItem
                  key={x.id}
                  title={x.name}
                  subtitle={[x.nickname, x.phone].filter(Boolean).join(' · ') || undefined}
                  onPress={() => {
                    setCustomer(x);
                    setCreating(false);
                    setDups(null);
                  }}
                />
              ))}
              <Button label="Cadastrar novo mesmo assim" kind="secondary" onPress={() => createNew(true)} />
            </Stack>
          ) : (
            <Row>
              <Button label="Voltar" kind="secondary" onPress={() => setCreating(false)} style={{ flex: 1 }} />
              <Button label="Cadastrar" onPress={() => createNew()} style={{ flex: 1 }} />
            </Row>
          )}
        </Card>
      ) : (
        <Stack gap={space.sm}>
          <Field label="Buscar cliente" value={search} onChangeText={setSearch} placeholder="Nome, apelido ou telefone" />
          <Card>
            {(results.data ?? []).slice(0, 8).map((x) => (
              <ListItem key={x.id} title={x.name} subtitle={[x.nickname, x.phone].filter(Boolean).join(' · ') || undefined} onPress={() => setCustomer(x)} />
            ))}
            {results.data && !results.data.length ? <T v="small">Nenhum cliente encontrado.</T> : null}
            <Button
              label="Cadastrar novo cliente"
              icon="plus"
              kind="ghost"
              onPress={() => {
                setNewName(search);
                setCreating(true);
              }}
            />
          </Card>
        </Stack>
      )}

      <Choice label="Banco" options={seatOptions.map((k) => ({ value: k, label: SEAT_LABEL[k] }))} value={seat} onChange={setSeat} />
      {!seatOptions.length ? <Notice>Esta viagem está lotada.</Notice> : null}

      <Field label="Endereço de embarque" value={pickup} onChangeText={setPickup} placeholder="Rua, número, bairro" />
      {addresses.data?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {addresses.data.map((a) => (
            <Pressable
              key={a}
              accessibilityRole="button"
              onPress={() => setPickup(a)}
              style={{ borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 }}>
              <T v="small" numberOfLines={1}>
                {a}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Field label="Endereço de desembarque" value={dropoff} onChangeText={setDropoff} placeholder={trip.destination} />
      <Field label="Horário de embarque (opcional)" value={time} onChangeText={setTime} placeholder={trip.departureTime} keyboardType="numbers-and-punctuation" />
      <Field label="Valor da passagem (R$)" value={fare} onChangeText={setFare} placeholder="40,00" keyboardType="decimal-pad" />
      <Choice label="Forma de pagamento" options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))} value={method} onChange={setMethod} />
      <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
      <ErrorBox message={error} />
    </Screen>
  );
}
