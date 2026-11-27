import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Choice, ErrorBox, Field, Loading, Notice, Screen, Stack } from '@/components/ui';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { createTrip, findConflicts, getTrip, updateTrip, type TripInput } from '@/database/repositories/trips';
import { addDays, parseBRDate, parseTimeInput, todayISO } from '@/domain/dates';
import type { Trip } from '@/types/models';
import { space } from '@/theme/theme';

const toBR = (iso: string) => iso.split('-').reverse().join('/');

export default function EditTrip() {
  const params = useLocalSearchParams<{ id?: string; date?: string; time?: string }>();
  const today = todayISO();
  const { run, error, setError } = useAction();
  const existing = useQuery((db) => (params.id ? getTrip(db, params.id) : Promise.resolve(null)), [params.id]);

  const [date, setDate] = useState(toBR(params.date ?? today));
  const [dep, setDep] = useState(params.time ?? '');
  const [arr, setArr] = useState('');
  const [origin, setOrigin] = useState('');
  const [dest, setDest] = useState('');
  const [notes, setNotes] = useState('');
  const [conflicts, setConflicts] = useState<Trip[] | null>(null);
  const [loaded, setLoaded] = useState(!params.id);

  useEffect(() => {
    const t = existing.data;
    if (t && !loaded) {
      setDate(toBR(t.date));
      setDep(t.departureTime);
      setArr(t.arrivalTime ?? '');
      setOrigin(t.origin);
      setDest(t.destination);
      setNotes(t.notes ?? '');
      setLoaded(true);
    }
  }, [existing.data, loaded]);

  // Any change invalidates a previous conflict warning.
  useEffect(() => setConflicts(null), [date, dep, arr]);

  const build = (): TripInput | null => {
    const iso = parseBRDate(date, today);
    if (!iso) return setError('Data inválida. Use dd/mm/aaaa.'), null;
    const d = parseTimeInput(dep);
    if (!d) return setError('Horário de saída inválido. Ex.: 07:00'), null;
    const a = arr.trim() ? parseTimeInput(arr) : null;
    if (arr.trim() && !a) return setError('Horário de chegada inválido'), null;
    return { date: iso, departureTime: d, arrivalTime: a, origin, destination: dest, notes };
  };

  const save = async () => {
    const input = build();
    if (!input) return;
    if (conflicts === null) {
      const found = await run((db) => findConflicts(db, input, params.id));
      if (found === undefined) return;
      if (found.length) return setConflicts(found);
    }
    if (params.id) {
      const ok = await run((db) => updateTrip(db, params.id!, input), 'Viagem atualizada');
      if (ok !== undefined) router.back();
    } else {
      const id = await run((db) => createTrip(db, input), 'Viagem criada');
      if (id) router.replace(`/viagem/${id}` as never);
    }
  };

  if (params.id && !loaded) {
    return (
      <Screen title="Editar viagem" back>
        <Loading />
      </Screen>
    );
  }

  const iso = parseBRDate(date, today);
  return (
    <Screen
      title={params.id ? 'Editar viagem' : 'Nova viagem'}
      back
      footer={<Button label={conflicts?.length ? 'Salvar mesmo assim' : 'Salvar viagem'} icon="check" onPress={save} />}>
      <Stack gap={space.lg}>
        <Choice
          options={[
            { value: today, label: 'Hoje' },
            { value: addDays(today, 1), label: 'Amanhã' },
            { value: addDays(today, 2), label: 'Depois de amanhã' },
          ]}
          value={iso}
          onChange={(v) => setDate(toBR(v))}
        />
        <Field label="Data" value={date} onChangeText={setDate} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
        <Field label="Horário de saída" value={dep} onChangeText={setDep} placeholder="07:00" keyboardType="numbers-and-punctuation" />
        <Field label="Chegada prevista (opcional)" value={arr} onChangeText={setArr} placeholder="09:10" keyboardType="numbers-and-punctuation" hint="Ajuda a detectar viagens no mesmo horário." />
        <Field label="Origem" value={origin} onChangeText={setOrigin} placeholder="Ex.: João Pessoa" autoCapitalize="words" />
        <Field label="Destino" value={dest} onChangeText={setDest} placeholder="Ex.: Campina Grande" autoCapitalize="words" />
        <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
        {conflicts?.length ? (
          <Notice>
            {`Esta viagem coincide com: ${conflicts.map((t) => `${t.departureTime} → ${t.destination}`).join('; ')}. Toque em "Salvar mesmo assim" para confirmar.`}
          </Notice>
        ) : null}
        <ErrorBox message={error} />
      </Stack>
    </Screen>
  );
}
