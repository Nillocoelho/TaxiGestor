import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, ErrorBox, Field, ListItem, Loading, Notice, Screen, Stack } from '@/components/ui';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { createCustomer, findDuplicates, getCustomer, updateCustomer, type CustomerInput } from '@/database/repositories/customers';
import type { Customer } from '@/types/models';
import { space } from '@/theme/theme';

export default function EditCustomer() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { run, error, setError } = useAction();
  const existing = useQuery((db) => (id ? getCustomer(db, id) : Promise.resolve(null)), [id]);
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [dups, setDups] = useState<Customer[] | null>(null);
  const [loaded, setLoaded] = useState(!id);

  useEffect(() => {
    const c = existing.data;
    if (c && !loaded) {
      setName(c.name);
      setNickname(c.nickname ?? '');
      setPhone(c.phone ?? '');
      setAddress(c.address ?? '');
      setNotes(c.notes ?? '');
      setLoaded(true);
    }
  }, [existing.data, loaded]);

  useEffect(() => setDups(null), [name, phone]);

  const save = async () => {
    if (!name.trim()) return setError('Informe o nome do cliente');
    const input: CustomerInput = { name, nickname, phone, address, notes };
    if (id) {
      const ok = await run((db) => updateCustomer(db, id, input), 'Cliente atualizado');
      if (ok !== undefined) router.back();
      return;
    }
    if (dups === null) {
      const found = await run((db) => findDuplicates(db, input));
      if (found === undefined) return;
      if (found.length) return setDups(found);
    }
    const newId = await run((db) => createCustomer(db, input), 'Cliente cadastrado');
    if (newId) router.replace(`/clientes/${newId}` as never);
  };

  if (id && !loaded) {
    return (
      <Screen title="Editar cliente" back>
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen
      title={id ? 'Editar cliente' : 'Novo cliente'}
      back
      footer={<Button label={dups?.length ? 'Cadastrar mesmo assim' : 'Salvar cliente'} icon="check" onPress={save} />}>
      <Stack gap={space.lg}>
        <Field label="Nome completo" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label="Apelido (opcional)" value={nickname} onChangeText={setNickname} placeholder="Ex.: Dona Maria" autoCapitalize="words" hint="O assistente de voz também reconhece o apelido." />
        <Field label="Telefone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="(83) 98800-1122" />
        <Field label="Endereço principal" value={address} onChangeText={setAddress} placeholder="Rua, número, bairro" />
        <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
        {dups?.length ? (
          <Stack gap={space.sm}>
            <Notice>Já existe cliente parecido. Abra o cadastro existente ou toque em “Cadastrar mesmo assim”.</Notice>
            <Card>
              {dups.map((c) => (
                <ListItem key={c.id} title={c.name} subtitle={[c.nickname, c.phone].filter(Boolean).join(' · ') || undefined} onPress={() => router.replace(`/clientes/${c.id}` as never)} />
              ))}
            </Card>
          </Stack>
        ) : null}
        <ErrorBox message={error} />
      </Stack>
    </Screen>
  );
}
