import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, EmptyState, ErrorBox, Loading, Screen } from '@/components/ui';
import { VehicleForm, formFromVehicle, formToDraft, type VehicleFormState } from '@/components/vehicle/VehicleForm';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getVehicle, updateVehicle } from '@/database/repositories/vehicles';

export default function EditVehicle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery((db) => getVehicle(db, id), [id]);
  const { run, error, setError } = useAction();
  const [form, setForm] = useState<VehicleFormState | null>(null);

  useEffect(() => {
    if (q.data && !form) setForm(formFromVehicle(q.data));
  }, [q.data, form]);

  const save = async () => {
    if (!form) return;
    const r = formToDraft(form);
    if (!r.draft) return setError(r.error ?? 'Dados inválidos');
    const ok = await run((db) => updateVehicle(db, id, r.draft!).then(() => true), 'Dados do carro salvos');
    if (ok) router.back();
  };

  if (q.loading && !q.data) {
    return (
      <Screen title="Editar veículo" back>
        <Loading />
      </Screen>
    );
  }
  if (!q.data || !form) {
    return (
      <Screen title="Editar veículo" back>
        <EmptyState title="Veículo não encontrado" />
      </Screen>
    );
  }
  return (
    <Screen title="Editar veículo" subtitle={q.data.model} back footer={<Button label="Salvar" icon="check" onPress={save} />}>
      <ErrorBox message={error} />
      <VehicleForm value={form} onChange={setForm} kmLabel="Quilometragem quando começou a usar" />
    </Screen>
  );
}
