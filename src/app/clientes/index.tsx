import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Card, EmptyState, Field, IconButton, ListItem, Loading, Pill, Screen, Toggle } from '@/components/ui';
import { useQuery } from '@/state/AppContext';
import { listCustomers } from '@/database/repositories/customers';

export default function Customers() {
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const q = useQuery((db) => listCustomers(db, { search, includeArchived: archived }), [search, archived]);

  return (
    <Screen title="Clientes" back right={<IconButton icon="plus" label="Novo cliente" tone="green" onPress={() => router.push('/clientes/editar' as never)} />}>
      <Field label="Buscar" value={search} onChangeText={setSearch} placeholder="Nome, apelido ou telefone" />
      <Toggle label="Mostrar arquivados" value={archived} onChange={setArchived} />
      {q.loading && !q.data ? (
        <Loading />
      ) : !q.data?.length ? (
        <EmptyState
          title={search ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'}
          text="Clientes cadastrados podem ser reservados em várias viagens."
          action={<Button label="Novo cliente" icon="plus" onPress={() => router.push('/clientes/editar' as never)} />}
        />
      ) : (
        <Card>
          {q.data.map((c) => (
            <ListItem
              key={c.id}
              icon="user"
              title={c.name}
              subtitle={[c.nickname, c.phone].filter(Boolean).join(' · ') || undefined}
              right={c.archived ? <Pill label="Arquivado" /> : undefined}
              onPress={() => router.push(`/clientes/${c.id}` as never)}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}
