import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Icon } from '@/components/Icon';
import { Between, Button, Card, EmptyState, ErrorBox, Loading, Pill, Row, Screen, Segmented, Stack, T } from '@/components/ui';
import { DELIVERY_TONE, openUrl, PaymentPill } from '@/components/finance/shared';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { listDeliveries, nextDeliveryAction, OPEN_DELIVERY_STATUSES, setDeliveryStatus } from '@/database/repositories/deliveries';
import { formatBRL } from '@/domain/money';
import { relativeDayLabel } from '@/domain/dates';
import { searchUrl } from '@/domain/maps';
import { DELIVERY_STATUS_LABEL, type Delivery } from '@/types/models';
import { space } from '@/theme/theme';

type Filter = 'abertos' | 'entregues' | 'todos';


export default function Fretes() {
  const [filter, setFilter] = useState<Filter>('abertos');
  const q = useQuery(
    (db) => listDeliveries(db, { status: filter === 'abertos' ? OPEN_DELIVERY_STATUSES : filter === 'entregues' ? ['entregue'] : undefined }),
    [filter],
  );
  const open = q.data?.filter((d) => OPEN_DELIVERY_STATUSES.includes(d.status)).length ?? 0;
  return (
    <Screen title="Fretes" subtitle={filter === 'abertos' ? `${open} em aberto` : 'Encomendas e entregas'}>
      <Segmented
        options={[
          { value: 'abertos', label: 'Abertos' },
          { value: 'entregues', label: 'Entregues' },
          { value: 'todos', label: 'Todos' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorBox message={q.error} />
      {!q.data ? (
        <Loading />
      ) : q.data.length === 0 ? (
        <EmptyState
          title={filter === 'abertos' ? 'Nenhum frete em aberto' : 'Nenhum frete aqui'}
          text="Registre encomendas para acompanhar coleta, entrega e pagamento."
        />
      ) : (
        <Stack>
          {q.data.map((d) => (
            <DeliveryCard key={d.id} d={d} />
          ))}
        </Stack>
      )}
      <Button label="Novo frete" icon="plus" onPress={() => router.push('/frete/editar')} />
    </Screen>
  );
}

function DeliveryCard({ d }: { d: Delivery }) {
  const { colors: c } = useApp();
  const { run, error } = useAction();
  const next = nextDeliveryAction(d.status);
  const nextAddress = d.status === 'agendado' || d.status === 'aguardando_coleta' ? d.pickupAddress ?? d.dropoffAddress : d.dropoffAddress;
  return (
    <Card onPress={() => router.push(`/frete/${d.id}`)} accessibilityLabel={`Frete ${d.description}`}>
      <Between>
        <T v="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
          {d.description}
        </T>
        <Pill label={DELIVERY_STATUS_LABEL[d.status]} tone={DELIVERY_TONE[d.status]} />
      </Between>
      <Row style={{ alignItems: 'flex-start' }}>
        <Icon name="pin" color={c.ink2} size={16} />
        <T v="small" style={{ flex: 1 }}>
          {d.pickupAddress ? `${d.pickupAddress} → ` : ''}
          {d.dropoffAddress}
        </T>
      </Row>
      <Between>
        <T v="small">
          {relativeDayLabel(d.date)}
          {d.time ? ` · ${d.time}` : ''} · {d.senderName}
        </T>
      </Between>
      <Between>
        <T v="bodyStrong">{formatBRL(d.priceCents)}</T>
        {d.status !== 'cancelado' ? <PaymentPill due={d.priceCents} paid={d.paidCents} /> : null}
      </Between>
      {next ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Abrir no Maps" kind="secondary" icon="pin" style={{ flex: 1 }} onPress={() => openUrl(searchUrl({ address: nextAddress }))} />
          <Button label={next.label} style={{ flex: 1 }} onPress={() => run((db) => setDeliveryStatus(db, d.id, next.status), DELIVERY_STATUS_LABEL[next.status]).then(() => undefined)} />
        </View>
      ) : null}
      <ErrorBox message={error} />
    </Card>
  );
}
