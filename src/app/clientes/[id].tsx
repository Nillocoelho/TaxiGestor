import { useState } from 'react';
import { Linking } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, ConfirmSheet, EmptyState, ErrorBox, Field, IconButton, KeyValue, Kpi, KpiGrid, ListItem, Loading, Pill, Row, Screen, SectionLabel, T } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import {
  addExtraAddress,
  anonymizeCustomer,
  customerStats,
  getCustomer,
  listExtraAddresses,
  removeExtraAddress,
  setCustomerArchived,
} from '@/database/repositories/customers';
import { formatShortDate } from '@/domain/dates';
import { searchUrl, telUrl, whatsappUrl } from '@/domain/maps';
import { formatBRL } from '@/domain/money';
import { RESERVATION_STATUS_LABEL, type ReservationStatus } from '@/types/models';

interface HistoryRow {
  id: string;
  trip_id: string;
  status: ReservationStatus;
  fare_cents: number;
  date: string;
  departure_time: string;
  destination: string;
}

export default function CustomerDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors: c } = useApp();
  const { run, error } = useAction();
  const [confirm, setConfirm] = useState(false);
  const [newAddress, setNewAddress] = useState('');
  const [newLabel, setNewLabel] = useState('');

  const q = useQuery(
    async (db) => {
      const customer = await getCustomer(db, id);
      if (!customer) return null;
      const [stats, extra, main, history] = await Promise.all([
        customerStats(db, id),
        listExtraAddresses(db, id),
        db.get<{ lat: number | null; lng: number | null }>('SELECT lat, lng FROM customers WHERE id = ?', [id]),
        db.all<HistoryRow>(
          `SELECT r.id, r.trip_id, r.status, r.fare_cents, t.date, t.departure_time, t.destination
             FROM reservations r JOIN trips t ON t.id = r.trip_id WHERE r.customer_id = ? ORDER BY t.date DESC, t.departure_time DESC LIMIT 30`,
          [id],
        ),
      ]);
      return { customer, stats, extra, main, history };
    },
    [id],
  );

  if (q.loading && !q.data) {
    return (
      <Screen title="Cliente" back>
        <Loading />
      </Screen>
    );
  }
  if (!q.data) {
    return (
      <Screen title="Cliente" back>
        <EmptyState title="Cliente não encontrado" />
      </Screen>
    );
  }
  const { customer, stats, extra, main, history } = q.data;
  const wa = customer.phone ? whatsappUrl(customer.phone) : null;
  const tel = customer.phone ? telUrl(customer.phone) : null;

  return (
    <Screen
      title={customer.name}
      subtitle={customer.nickname ?? undefined}
      back
      right={<IconButton icon="edit" label="Editar cliente" onPress={() => router.push(`/clientes/editar?id=${customer.id}` as never)} />}>
      {customer.archived ? <Pill label="Arquivado" /> : null}
      <Card>
        <KeyValue
          items={[
            ['Telefone', customer.phone ?? 'Não informado'],
            ['Endereço', customer.address ?? 'Não informado'],
            ['Observações', customer.notes ?? '—'],
          ]}
        />
        {tel || wa ? (
          <Row>
            {tel ? <Button label="Ligar" icon="phone" kind="secondary" onPress={() => Linking.openURL(tel).catch(() => undefined)} style={{ flex: 1 }} /> : null}
            {wa ? <Button label="WhatsApp" icon="chat" kind="secondary" onPress={() => Linking.openURL(wa).catch(() => undefined)} style={{ flex: 1 }} /> : null}
          </Row>
        ) : null}
      </Card>

      <KpiGrid>
        <Kpi label="Viagens" value={String(stats.trips)} />
        <Kpi label="Última viagem" value={stats.lastTripDate ? formatShortDate(stats.lastTripDate) : '—'} />
        <Kpi label="Pago" value={formatBRL(stats.paidCents)} color={c.green} />
        <Kpi label="Pendente" value={formatBRL(stats.pendingCents)} color={stats.pendingCents ? c.orange : undefined} />
      </KpiGrid>

      <SectionLabel>Endereços</SectionLabel>
      <Card>
        {customer.address ? (
          <ListItem
            icon="pin"
            title={customer.address}
            subtitle={main?.lat != null ? 'Principal · ponto exato salvo' : 'Principal'}
            onPress={() => Linking.openURL(searchUrl({ address: customer.address!, lat: main?.lat, lng: main?.lng })).catch(() => undefined)}
          />
        ) : null}
        {extra.map((a) => (
          <ListItem
            key={a.id}
            icon="pin"
            title={a.address}
            subtitle={[a.label, a.lat != null ? 'ponto exato salvo' : null].filter(Boolean).join(' · ') || undefined}
            onPress={() => Linking.openURL(searchUrl(a)).catch(() => undefined)}
            right={<IconButton icon="trash" label="Remover endereço" onPress={() => run((db) => removeExtraAddress(db, a.id), 'Endereço removido')} />}
          />
        ))}
        {!customer.address && !extra.length ? <T v="small">Nenhum endereço cadastrado.</T> : null}
        <Field label="Novo endereço" value={newAddress} onChangeText={setNewAddress} placeholder="Rua, número, bairro" />
        <Field label="Apelido do endereço (opcional)" value={newLabel} onChangeText={setNewLabel} placeholder="Ex.: Trabalho, casa da filha" />
        <Button
          label="Adicionar endereço"
          kind="secondary"
          icon="plus"
          disabled={!newAddress.trim()}
          onPress={async () => {
            const ok = await run((db) => addExtraAddress(db, customer.id, newAddress, newLabel), 'Endereço adicionado');
            if (ok !== undefined) {
              setNewAddress('');
              setNewLabel('');
            }
          }}
        />
        <T v="small">Ao confirmar um embarque, o app guarda o ponto exato do GPS para abrir certo no Maps da próxima vez.</T>
      </Card>

      <SectionLabel>Histórico</SectionLabel>
      {history.length ? (
        <Card>
          {history.map((h) => (
            <ListItem
              key={h.id}
              title={`${formatShortDate(h.date)} · ${h.departure_time}`}
              subtitle={`${h.destination} · ${formatBRL(h.fare_cents)}`}
              right={<Pill label={RESERVATION_STATUS_LABEL[h.status]} tone={h.status === 'cancelado' ? 'red' : h.status === 'reservado' ? 'green' : 'neutral'} />}
              onPress={() => router.push(`/viagem/${h.trip_id}` as never)}
            />
          ))}
        </Card>
      ) : (
        <T v="small">Nenhuma viagem ainda.</T>
      )}

      <ErrorBox message={error} />
      <Button
        label={customer.archived ? 'Desarquivar' : 'Arquivar'}
        kind="secondary"
        onPress={() => run((db) => setCustomerArchived(db, customer.id, !customer.archived), customer.archived ? 'Cliente desarquivado' : 'Cliente arquivado')}
      />
      <Button label="Remover dados pessoais" kind="danger" onPress={() => setConfirm(true)} />
      <ConfirmSheet
        visible={confirm}
        title="Remover dados pessoais?"
        message="Nome, telefone, endereços e observações serão apagados. As viagens e pagamentos continuam no histórico como “Cliente removido”. Não dá para desfazer."
        confirmLabel="Remover"
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          const ok = await run((db) => anonymizeCustomer(db, customer.id), 'Dados pessoais removidos');
          setConfirm(false);
          if (ok !== undefined) router.back();
        }}
      />
    </Screen>
  );
}
