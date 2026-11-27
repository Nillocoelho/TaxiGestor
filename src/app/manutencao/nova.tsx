import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Choice, ErrorBox, Field, Loading, Screen, SectionLabel } from '@/components/ui';
import { DateField, dateFromInput, parseIntOrNull, PaymentChoice } from '@/components/finance/shared';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle } from '@/database/repositories/vehicles';
import { addMaintenance } from '@/database/repositories/vehicleCare';
import { formatShortDate, todayISO } from '@/domain/dates';
import { parseMoney, type PaymentMethod } from '@/domain/money';
import { MAINTENANCE_CATEGORIES, MAINTENANCE_CATEGORY_LABEL, type MaintenanceCategory } from '@/types/models';

const OPTIONS = MAINTENANCE_CATEGORIES.map((c) => ({ value: c, label: MAINTENANCE_CATEGORY_LABEL[c] }));

export default function NovaManutencao() {
  const q = useQuery((db) => getActiveVehicle(db));
  const { run, error, setError } = useAction();
  const [category, setCategory] = useState<MaintenanceCategory | null>(null);
  const [date, setDate] = useState(formatShortDate(todayISO()));
  const [odometer, setOdometer] = useState('');
  const [description, setDescription] = useState('');
  const [cost, setCost] = useState('');
  const [shop, setShop] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [nextKm, setNextKm] = useState('');
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [notes, setNotes] = useState('');

  const v = q.data;
  if (!v) {
    return (
      <Screen title="Nova manutenção" back>
        {q.loading ? <Loading /> : <ErrorBox message="Cadastre um veículo antes de registrar manutenções." />}
      </Screen>
    );
  }

  const save = async () => {
    if (!category) return setError('Escolha o tipo de manutenção');
    const iso = dateFromInput(date);
    if (!iso) return setError('Data inválida. Use dd/mm/aaaa.');
    const costCents = cost.trim() ? parseMoney(cost) : 0;
    if (costCents == null) return setError('Valor inválido');
    const next = nextDate.trim() ? dateFromInput(nextDate) : null;
    if (nextDate.trim() && !next) return setError('Data da próxima manutenção inválida');
    const ok = await run(
      (db) =>
        addMaintenance(db, {
          vehicleId: v.id,
          date: iso,
          odometerKm: odometer.trim() ? parseIntOrNull(odometer) : null,
          category,
          description,
          costCents,
          shop,
          nextDate: next,
          nextKm: nextKm.trim() ? parseIntOrNull(nextKm) : null,
          paymentMethod: method,
          notes,
        }),
      'Manutenção registrada',
    );
    if (ok) router.back();
  };

  return (
    <Screen title="Nova manutenção" subtitle={v.model} back footer={<Button label="Salvar" onPress={save} />}>
      <ErrorBox message={error} />
      <Choice label="Tipo" options={OPTIONS} value={category} onChange={setCategory} />
      <DateField label="Data" value={date} onChange={setDate} quick={['ontem', 'hoje']} />
      <Field label="Hodômetro (km)" value={odometer} onChangeText={setOdometer} keyboardType="number-pad" hint={`Último registrado: ${v.currentKm.toLocaleString('pt-BR')} km`} />
      <Field label="Descrição" value={description} onChangeText={setDescription} placeholder="Ex.: Óleo e filtro de óleo" />
      <Field label="Valor (R$)" value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="0,00" hint="Se houver valor, ele entra como despesa no financeiro." />
      <Field label="Oficina (opcional)" value={shop} onChangeText={setShop} />
      <PaymentChoice value={method} onChange={setMethod} />

      <SectionLabel>Próxima manutenção (opcional)</SectionLabel>
      <Field label="Até a data" value={nextDate} onChangeText={setNextDate} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
      <Field label="Ou aos (km)" value={nextKm} onChangeText={setNextKm} keyboardType="number-pad" hint="Conforme o manual do seu carro" />
      <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
    </Screen>
  );
}
