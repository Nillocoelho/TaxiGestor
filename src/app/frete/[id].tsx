import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import {
  Between,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  ErrorBox,
  Field,
  KeyValue,
  Loading,
  Pill,
  Screen,
  SectionLabel,
  Sheet,
  Stack,
  T,
} from '@/components/ui';
import { DELIVERY_TONE, openUrl, PaymentChoice, PaymentPill } from '@/components/finance/shared';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getDelivery, nextDeliveryAction, setDeliveryStatus } from '@/database/repositories/deliveries';
import { listPayments, registerPayment, reversePayment } from '@/database/repositories/finance';
import { getTrip } from '@/database/repositories/trips';
import { centsToInput, formatBRL, parseMoney, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/domain/money';
import { formatShortDate, todayISO } from '@/domain/dates';
import { searchUrl, telUrl, whatsappUrl } from '@/domain/maps';
import { newId } from '@/domain/ids';
import { photoSource } from '@/services/files';
import { DELIVERY_STATUS_LABEL } from '@/types/models';
import { space } from '@/theme/theme';

export default function FreteDetalhe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { run, error } = useAction();
  const q = useQuery(
    async (db) => {
      const d = await getDelivery(db, id);
      if (!d) return null;
      const [payments, trip] = await Promise.all([listPayments(db, { deliveryId: id }), d.tripId ? getTrip(db, d.tripId) : null]);
      return { d, payments, trip };
    },
    [id],
  );
  const [paying, setPaying] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [reverse, setReverse] = useState<string | null>(null);

  if (q.data === null) {
    return (
      <Screen title="Frete" back>
        <EmptyState title="Frete não encontrado" />
      </Screen>
    );
  }
  if (!q.data) {
    return (
      <Screen title="Frete" back>
        <Loading />
      </Screen>
    );
  }
  const { d, payments, trip } = q.data;
  const next = nextDeliveryAction(d.status);
  const remaining = d.priceCents - d.paidCents;
  const closed = d.status === 'entregue' || d.status === 'cancelado';

  return (
    <Screen title={d.description} subtitle={DELIVERY_STATUS_LABEL[d.status]} back>
      <ErrorBox message={error} />
      <Card>
        <Between>
          <Pill label={DELIVERY_STATUS_LABEL[d.status]} tone={DELIVERY_TONE[d.status]} />
          {d.status !== 'cancelado' ? <PaymentPill due={d.priceCents} paid={d.paidCents} /> : null}
        </Between>
        {d.photoUri ? (
          <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden' }}>
            <Image source={photoSource(d.photoUri)} style={{ flex: 1 }} contentFit="cover" accessibilityLabel="Foto da encomenda" />
          </View>
        ) : null}
        <KeyValue
          items={[
            ['Remetente', `${d.senderName}${d.senderPhone ? ` · ${d.senderPhone}` : ''}`],
            ['Destinatário', d.recipientName ? `${d.recipientName}${d.recipientPhone ? ` · ${d.recipientPhone}` : ''}` : 'Não informado'],
            ['Encomenda', d.description],
            ['Quantidade', String(d.quantity)],
            ['Coleta', d.pickupAddress ?? 'Não informada'],
            ['Entrega', d.dropoffAddress],
            ['Data', `${formatShortDate(d.date)}${d.time ? ` às ${d.time}` : ''}`],
            ['Valor', formatBRL(d.priceCents)],
            ['Pago', formatBRL(d.paidCents)],
            ...(d.paymentMethod ? ([['Pagamento', PAYMENT_METHOD_LABEL[d.paymentMethod]]] as [string, string][]) : []),
            ...(d.notes ? ([['Observações', d.notes]] as [string, string][]) : []),
          ]}
        />
        {trip ? (
          <Button
            label={`Viagem ${formatShortDate(trip.date)} ${trip.departureTime} → ${trip.destination}`}
            kind="secondary"
            icon="route"
            onPress={() => router.push(`/viagem/${trip.id}`)}
          />
        ) : null}
      </Card>

      {next ? (
        <Button label={next.label} icon="check" onPress={() => run((db) => setDeliveryStatus(db, d.id, next.status), DELIVERY_STATUS_LABEL[next.status]).then(() => undefined)} />
      ) : null}
      {d.status !== 'cancelado' && remaining > 0 ? <Button label="Registrar pagamento" icon="money" kind="secondary" onPress={() => setPaying(true)} /> : null}

      <SectionLabel>Endereços e contatos</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {d.pickupAddress ? (
          <Button label="Coleta no Maps" kind="secondary" icon="pin" style={{ flexGrow: 1 }} onPress={() => openUrl(searchUrl({ address: d.pickupAddress! }))} />
        ) : null}
        <Button label="Entrega no Maps" kind="secondary" icon="pin" style={{ flexGrow: 1 }} onPress={() => openUrl(searchUrl({ address: d.dropoffAddress }))} />
      </View>
      <Contact name="Remetente" phone={d.senderPhone} />
      <Contact name="Destinatário" phone={d.recipientPhone} />

      <SectionLabel>Pagamentos</SectionLabel>
      <Card>
        {payments.length === 0 ? (
          <T v="small">Nenhum pagamento registrado.</T>
        ) : (
          payments.map((p) => (
            <Between key={p.id} style={{ paddingVertical: 4 }}>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong" style={p.status === 'estornado' ? { textDecorationLine: 'line-through' } : undefined}>
                  {formatBRL(p.amount_cents)}
                </T>
                <T v="small">
                  {formatShortDate(p.paid_at)} · {PAYMENT_METHOD_LABEL[p.method]}
                  {p.status === 'estornado' ? ' · estornado' : ''}
                </T>
              </View>
              {p.status === 'ativo' ? <Button label="Estornar" kind="ghost" onPress={() => setReverse(p.id)} /> : null}
            </Between>
          ))
        )}
      </Card>

      {!closed ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Editar" kind="secondary" icon="edit" style={{ flex: 1 }} onPress={() => router.push(`/frete/editar?id=${d.id}`)} />
          <Button label="Cancelar frete" kind="danger" style={{ flex: 1 }} onPress={() => setCancel(true)} />
        </View>
      ) : null}

      <PaymentSheet visible={paying} remaining={remaining} defaultMethod={d.paymentMethod} deliveryId={d.id} onClose={() => setPaying(false)} />
      <ConfirmSheet
        visible={cancel}
        title="Cancelar este frete?"
        message="O frete sai das paradas da viagem. Pagamentos já registrados continuam no histórico e podem ser estornados."
        confirmLabel="Cancelar frete"
        onCancel={() => setCancel(false)}
        onConfirm={async () => {
          setCancel(false);
          await run((db) => setDeliveryStatus(db, d.id, 'cancelado'), 'Frete cancelado');
        }}
      />
      <ConfirmSheet
        visible={!!reverse}
        title="Estornar pagamento?"
        message="O valor sai do faturamento e volta a ficar pendente. O registro continua no histórico como estornado."
        confirmLabel="Estornar"
        onCancel={() => setReverse(null)}
        onConfirm={async () => {
          const pid = reverse!;
          setReverse(null);
          await run((db) => reversePayment(db, pid), 'Pagamento estornado');
        }}
      />
    </Screen>
  );
}

function Contact({ name, phone }: { name: string; phone: string | null }) {
  if (!phone) return null;
  const wa = whatsappUrl(phone);
  const tel = telUrl(phone);
  return (
    <Card>
      <T v="small">
        {name}: <T v="bodyStrong" selectable>{phone}</T>
      </T>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {tel ? <Button label="Ligar" kind="secondary" icon="phone" style={{ flex: 1 }} onPress={() => openUrl(tel)} /> : null}
        {wa ? <Button label="WhatsApp" kind="secondary" icon="chat" style={{ flex: 1 }} onPress={() => openUrl(wa)} /> : null}
      </View>
    </Card>
  );
}

function PaymentSheet({
  visible,
  remaining,
  defaultMethod,
  deliveryId,
  onClose,
}: {
  visible: boolean;
  remaining: number;
  defaultMethod: PaymentMethod | null;
  deliveryId: string;
  onClose: () => void;
}) {
  const { run, error, setError } = useAction();
  const [amount, setAmount] = useState(centsToInput(remaining));
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod ?? 'pix');
  // One key per opened form: tapping "Registrar" twice never charges twice.
  const key = useMemo(() => (visible ? newId() : ''), [visible]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Registrar pagamento">
      <T v="small">Em aberto: {formatBRL(remaining)}</T>
      <Field label="Valor recebido (R$)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <PaymentChoice value={method} onChange={setMethod} />
      <ErrorBox message={error} />
      <Stack gap={space.sm}>
        <Button
          label="Registrar"
          onPress={async () => {
            const cents = parseMoney(amount);
            if (cents == null || cents <= 0) return setError('Informe um valor válido');
            const ok = await run((db) => registerPayment(db, { deliveryId, amountCents: cents, method, date: todayISO(), idempotencyKey: key }), 'Pagamento registrado');
            if (ok) onClose();
          }}
        />
        <Button label="Voltar" kind="secondary" onPress={onClose} />
      </Stack>
    </Sheet>
  );
}
