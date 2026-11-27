import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Card, ErrorBox, Field, KeyValue, ListItem, Loading, Notice, Row, Screen, SectionLabel, Stack, T } from '@/components/ui';
import { CarPicture } from '@/components/vehicle/CarSide';
import { VehicleForm, formToDraft, suggestedForm, type VehicleFormState } from '@/components/vehicle/VehicleForm';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle, planReplacement, replaceVehicle, vehicleTitle, type ReplacementPlan } from '@/database/repositories/vehicles';
import { formatShortDate, parseBRDate, todayISO } from '@/domain/dates';
import { SEAT_LAYOUT_LABEL, type VehicleDraft } from '@/domain/vehicles';

export default function ReplaceVehicle() {
  const { db, colors: c } = useApp();
  const { run, error, setError } = useAction();
  const q = useQuery((d) => getActiveVehicle(d));
  const [step, setStep] = useState(1);
  const [endDate, setEndDate] = useState(formatShortDate(todayISO()));
  const [finalKm, setFinalKm] = useState('');
  const [form, setForm] = useState<VehicleFormState>({ ...suggestedForm(), model: '', brand: '' });
  const [draft, setDraft] = useState<VehicleDraft | null>(null);
  const [plan, setPlan] = useState<ReplacementPlan | null>(null);
  const [checking, setChecking] = useState(false);

  const old = q.data;

  const next1 = () => {
    if (!old) return;
    const d = parseBRDate(endDate);
    if (!d) return setError('Data inválida (use dd/mm/aaaa)');
    const km = Number(finalKm.replace(/\./g, ''));
    if (!finalKm.trim() || !Number.isFinite(km)) return setError('Informe a quilometragem final do carro atual');
    if (km < old.initialKm) return setError('A quilometragem final não pode ser menor que a inicial');
    setError(null);
    setForm((f) => ({ ...f, startedAt: formatShortDate(d) }));
    setStep(2);
  };

  const next2 = async () => {
    const r = formToDraft(form);
    if (!r.draft) return setError(r.error ?? 'Dados inválidos');
    setError(null);
    setDraft(r.draft);
    setChecking(true);
    try {
      setPlan(await planReplacement(db, r.draft.seatLayout));
      setStep(3);
    } finally {
      setChecking(false);
    }
  };

  const confirm = async () => {
    if (!draft) return;
    const res = await run(
      (d) => replaceVehicle(d, { endDate: parseBRDate(endDate)!, finalKm: Number(finalKm.replace(/\./g, '')), newVehicle: draft }),
      'Veículo substituído',
    );
    if (res) router.replace('/garagem');
  };

  if (q.loading && !q.data) {
    return (
      <Screen title="Substituir veículo" back>
        <Loading />
      </Screen>
    );
  }
  if (!old) {
    return (
      <Screen title="Substituir veículo" back>
        <Notice>Nenhum veículo ativo para substituir.</Notice>
      </Screen>
    );
  }

  const blocked = !!plan && (plan.blockers.length > 0 || plan.issues.length > 0);

  return (
    <Screen
      title="Substituir veículo"
      subtitle={`Passo ${step} de 4`}
      back
      footer={
        <Row>
          {step > 1 ? <Button label="Voltar" kind="secondary" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
          {step === 1 ? <Button label="Continuar" onPress={next1} style={{ flex: 1 }} /> : null}
          {step === 2 ? <Button label="Verificar viagens" onPress={next2} loading={checking} style={{ flex: 1 }} /> : null}
          {step === 3 ? <Button label="Continuar" onPress={() => setStep(4)} disabled={blocked} style={{ flex: 1 }} /> : null}
          {step === 4 ? <Button label="Confirmar troca" icon="swap" onPress={confirm} style={{ flex: 1 }} /> : null}
        </Row>
      }>
      <ErrorBox message={error} />

      {step === 1 ? (
        <Stack>
          <Card>
            <T v="label">Carro atual</T>
            <CarPicture photoUri={old.photoUri} color={old.colorHex} bodyType={old.bodyType} width={260} />
            <T v="big">{vehicleTitle(old)}</T>
            <KeyValue
              items={[
                ['Em uso desde', formatShortDate(old.startedAt)],
                ['Km inicial', `${old.initialKm.toLocaleString('pt-BR')} km`],
                ['Hodômetro atual', `${old.currentKm.toLocaleString('pt-BR')} km`],
              ]}
            />
          </Card>
          <Field label="Último dia com este carro" value={endDate} onChangeText={setEndDate} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          <Field
            label="Quilometragem final do hodômetro"
            value={finalKm}
            onChangeText={(s) => setFinalKm(s.replace(/[^\d.]/g, ''))}
            keyboardType="number-pad"
            hint={`Hodômetro registrado no app: ${old.currentKm.toLocaleString('pt-BR')} km`}
          />
        </Stack>
      ) : null}

      {step === 2 ? (
        <Stack>
          <T v="title">Carro novo</T>
          <VehicleForm value={form} onChange={setForm} kmLabel="Quilometragem do carro novo" />
        </Stack>
      ) : null}

      {step === 3 && plan ? (
        <Stack>
          <T v="title">Viagens futuras</T>
          {plan.blockers.map((b) => (
            <Notice key={b}>{b}</Notice>
          ))}
          {plan.issues.length ? (
            <>
              <Notice>Algumas viagens não cabem no carro novo. Reorganize os passageiros antes. Ninguém é cancelado automaticamente.</Notice>
              <Card>
                {plan.issues.map((i) => (
                  <ListItem key={i.tripId} title={i.tripLabel} subtitle={i.reason} icon="alert" onPress={() => router.push(`/viagem/${i.tripId}` as never)} />
                ))}
              </Card>
            </>
          ) : null}
          {!blocked ? (
            <Notice tone="green">
              {plan.futureTrips === 0
                ? 'Não há viagens futuras. Tudo pronto para a troca.'
                : `${plan.futureTrips} viagem(ns) futura(s) cabem no carro novo e serão passadas para ele.`}
            </Notice>
          ) : null}
        </Stack>
      ) : null}

      {step === 4 && draft ? (
        <Stack>
          <T v="title">Resumo da troca</T>
          <Card>
            <T v="label">Sai</T>
            <KeyValue
              items={[
                ['Carro', vehicleTitle(old)],
                ['Até', endDate],
                ['Km final', `${Number(finalKm.replace(/\./g, '')).toLocaleString('pt-BR')} km`],
              ]}
            />
          </Card>
          <Card>
            <T v="label">Entra</T>
            <CarPicture photoUri={null} color={draft.colorHex} bodyType={draft.bodyType} width={240} />
            <KeyValue
              items={[
                ['Carro', `${draft.brand} ${draft.model}`],
                ['Lugares', SEAT_LAYOUT_LABEL[draft.seatLayout]],
                ['Km inicial', `${draft.initialKm.toLocaleString('pt-BR')} km`],
                ['Viagens que passam', String(plan?.futureTrips ?? 0)],
              ]}
            />
          </Card>
          <SectionLabel>O que é preservado</SectionLabel>
          <T>Clientes, viagens, fretes, finanças, abastecimentos e manutenções continuam guardados. O carro antigo fica em “Veículos anteriores” com todo o histórico.</T>
          <T v="small" color={c.ink2}>
            Viagens concluídas continuam ligadas ao carro antigo.
          </T>
        </Stack>
      ) : null}
    </Screen>
  );
}
