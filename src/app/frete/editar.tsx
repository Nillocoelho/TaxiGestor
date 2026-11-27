import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Button, Choice, ErrorBox, Field, Loading, Notice, Screen, SectionLabel, Stack } from '@/components/ui';
import { DateField, dateFromInput, PaymentChoice } from '@/components/finance/shared';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { createDelivery, getDelivery, updateDelivery, type DeliveryInput } from '@/database/repositories/deliveries';
import { listTrips } from '@/database/repositories/trips';
import { centsToInput, parseMoney, type PaymentMethod } from '@/domain/money';
import { formatShortDate, parseTimeInput, relativeDayLabel, todayISO } from '@/domain/dates';
import { deletePhoto, photoSource, pickPhoto } from '@/services/files';
import { space } from '@/theme/theme';

export default function FreteEditar() {
  const params = useLocalSearchParams<{ id?: string; tripId?: string }>();
  const editing = !!params.id;
  const { run, error, setError } = useAction();
  const q = useQuery(
    async (db) => ({
      delivery: params.id ? await getDelivery(db, params.id) : null,
      trips: await listTrips(db, { from: todayISO(), status: ['agendada'] }),
    }),
    [params.id],
  );

  const [f, setF] = useState({
    senderName: '',
    senderPhone: '',
    recipientName: '',
    recipientPhone: '',
    description: '',
    quantity: '1',
    pickupAddress: '',
    dropoffAddress: '',
    date: formatShortDate(todayISO()),
    time: '',
    price: '',
    notes: '',
  });
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [tripId, setTripId] = useState<string>(params.tripId ?? 'nenhuma');
  const [photo, setPhoto] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!editing);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    const d = q.data?.delivery;
    if (!d || loaded) return;
    setF({
      senderName: d.senderName,
      senderPhone: d.senderPhone ?? '',
      recipientName: d.recipientName ?? '',
      recipientPhone: d.recipientPhone ?? '',
      description: d.description,
      quantity: String(d.quantity),
      pickupAddress: d.pickupAddress ?? '',
      dropoffAddress: d.dropoffAddress,
      date: formatShortDate(d.date),
      time: d.time ?? '',
      price: centsToInput(d.priceCents),
      notes: d.notes ?? '',
    });
    setMethod(d.paymentMethod);
    setTripId(d.tripId ?? 'nenhuma');
    setPhoto(d.photoUri);
    setLoaded(true);
  }, [q.data, loaded]);

  if (!q.data || !loaded) {
    return (
      <Screen title={editing ? 'Editar frete' : 'Novo frete'} back>
        <Loading />
      </Screen>
    );
  }

  const tripOptions = [
    { value: 'nenhuma', label: 'Frete avulso' },
    ...q.data.trips.map((t) => ({ value: t.id, label: `${relativeDayLabel(t.date)} ${t.departureTime} → ${t.destination}` })),
  ];

  const save = async () => {
    const date = dateFromInput(f.date);
    if (!date) return setError('Data inválida. Use dd/mm/aaaa.');
    const time = f.time.trim() ? parseTimeInput(f.time) : null;
    if (f.time.trim() && !time) return setError('Horário inválido. Use, por exemplo, 14:30.');
    const price = f.price.trim() ? parseMoney(f.price) : 0;
    if (price == null) return setError('Valor inválido');
    const quantity = Number(f.quantity.replace(/\D/g, '') || '0');
    const input: DeliveryInput = {
      senderName: f.senderName,
      senderPhone: f.senderPhone,
      recipientName: f.recipientName,
      recipientPhone: f.recipientPhone,
      description: f.description,
      quantity,
      pickupAddress: f.pickupAddress,
      dropoffAddress: f.dropoffAddress,
      date,
      time,
      priceCents: price,
      paymentMethod: method,
      notes: f.notes,
      tripId: tripId === 'nenhuma' ? null : tripId,
      photoUri: photo,
    };
    const id = await run((db) => (editing ? updateDelivery(db, params.id!, input).then(() => params.id!) : createDelivery(db, input)), editing ? 'Frete atualizado' : 'Frete registrado');
    if (id) router.replace(`/frete/${id}`);
  };

  const takePhoto = async (src: 'camera' | 'galeria') => {
    try {
      const rel = await pickPhoto(src);
      if (rel) {
        if (photo && photo !== q.data?.delivery?.photoUri) deletePhoto(photo);
        setPhoto(rel);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível usar a foto');
    }
  };

  return (
    <Screen title={editing ? 'Editar frete' : 'Novo frete'} back footer={<Button label={editing ? 'Salvar alterações' : 'Registrar frete'} onPress={save} />}>
      <ErrorBox message={error} />
      <SectionLabel>Encomenda</SectionLabel>
      <Field label="Descrição" value={f.description} onChangeText={set('description')} placeholder="Ex.: 2 caixas médias" />
      <Field label="Quantidade" value={f.quantity} onChangeText={set('quantity')} keyboardType="number-pad" />
      <Notice tone="blue">Fretes não ocupam bancos. Se a encomenda for grande, bloqueie um banco na viagem.</Notice>

      <SectionLabel>Quem envia e quem recebe</SectionLabel>
      <Field label="Remetente" value={f.senderName} onChangeText={set('senderName')} autoCapitalize="words" />
      <Field label="Telefone do remetente" value={f.senderPhone} onChangeText={set('senderPhone')} keyboardType="phone-pad" />
      <Field label="Destinatário" value={f.recipientName} onChangeText={set('recipientName')} autoCapitalize="words" />
      <Field label="Telefone do destinatário" value={f.recipientPhone} onChangeText={set('recipientPhone')} keyboardType="phone-pad" />

      <SectionLabel>Endereços</SectionLabel>
      <Field label="Endereço de coleta" value={f.pickupAddress} onChangeText={set('pickupAddress')} hint="Deixe em branco se a encomenda já está com você" />
      <Field label="Endereço de entrega" value={f.dropoffAddress} onChangeText={set('dropoffAddress')} />

      <SectionLabel>Quando e quanto</SectionLabel>
      <DateField label="Data" value={f.date} onChange={set('date')} />
      <Field label="Horário (opcional)" value={f.time} onChangeText={set('time')} placeholder="14:30" keyboardType="numbers-and-punctuation" />
      <Field label="Valor (R$)" value={f.price} onChangeText={set('price')} keyboardType="decimal-pad" placeholder="0,00" />
      <PaymentChoice value={method} onChange={setMethod} label="Forma de pagamento combinada" />

      <SectionLabel>Viagem</SectionLabel>
      <Choice options={tripOptions} value={tripId} onChange={setTripId} />

      <SectionLabel>Foto (opcional)</SectionLabel>
      {photo ? (
        <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden' }}>
          <Image source={photoSource(photo)} style={{ flex: 1 }} contentFit="cover" accessibilityLabel="Foto da encomenda" />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Câmera" kind="secondary" icon="camera" style={{ flex: 1 }} onPress={() => takePhoto('camera')} />
        <Button label="Galeria" kind="secondary" style={{ flex: 1 }} onPress={() => takePhoto('galeria')} />
      </View>
      {photo ? <Button label="Remover foto" kind="ghost" onPress={() => setPhoto(null)} /> : null}

      <Stack gap={space.sm}>
        <Field label="Observações" value={f.notes} onChangeText={set('notes')} multiline />
      </Stack>
    </Screen>
  );
}
