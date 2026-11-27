import { useState } from 'react';
import { router } from 'expo-router';
import { Between, Button, Card, ErrorBox, Field, Loading, Screen, T } from '@/components/ui';
import { DateField, dateFromInput, parseDecimal, parseIntOrNull, PaymentChoice } from '@/components/finance/shared';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle } from '@/database/repositories/vehicles';
import { addCharge } from '@/database/repositories/vehicleCare';
import { formatShortDate, todayISO } from '@/domain/dates';
import { formatBRL, parseMoney, type PaymentMethod } from '@/domain/money';

export default function NovaRecarga() {
  const q = useQuery((db) => getActiveVehicle(db));
  const { run, error, setError } = useAction();
  const [date, setDate] = useState(formatShortDate(todayISO()));
  const [total, setTotal] = useState('');
  const [kwh, setKwh] = useState('');
  const [odometer, setOdometer] = useState('');
  const [notes, setNotes] = useState('');
  const [method, setMethod] = useState<PaymentMethod | null>(null);

  const v = q.data;
  if (!v) {
    return (
      <Screen title="Recarga" back>
        {q.loading ? <Loading /> : <ErrorBox message="Cadastre um veículo antes de registrar recargas." />}
      </Screen>
    );
  }

  const totalCents = total.trim() ? parseMoney(total) : 0;
  const kwhNum = parseDecimal(kwh);
  const perKwh = totalCents && kwhNum ? Math.round(totalCents / kwhNum) : null;

  const save = async () => {
    const iso = dateFromInput(date);
    if (!iso) return setError('Data inválida. Use dd/mm/aaaa.');
    if (totalCents == null) return setError('Valor inválido');
    if (kwhNum == null || kwhNum <= 0) return setError('Informe quantos kWh foram carregados');
    const km = odometer.trim() ? parseIntOrNull(odometer) : null;
    const ok = await run(
      (db) => addCharge(db, { vehicleId: v.id, date: iso, kwh: kwhNum, totalCents, odometerKm: km, paymentMethod: method, notes }),
      'Recarga registrada',
    );
    if (ok) router.back();
  };

  return (
    <Screen title="Nova recarga" subtitle={v.model} back footer={<Button label="Salvar" onPress={save} />}>
      <ErrorBox message={error} />
      <DateField label="Data" value={date} onChange={setDate} quick={['ontem', 'hoje']} />
      <Field label="Energia carregada (kWh)" value={kwh} onChangeText={setKwh} keyboardType="decimal-pad" placeholder="Ex.: 18,5" hint="Aparece no carregador ou no app do eletroposto." />
      <Field label="Valor pago (R$)" value={total} onChangeText={setTotal} keyboardType="decimal-pad" placeholder="0,00" hint="Deixe em branco se a recarga foi grátis." />
      {perKwh != null ? (
        <Card>
          <Between>
            <T v="small">Preço por kWh</T>
            <T v="bodyStrong">{formatBRL(perKwh)}</T>
          </Between>
        </Card>
      ) : null}
      <Field
        label="Hodômetro (km)"
        value={odometer}
        onChangeText={setOdometer}
        keyboardType="number-pad"
        hint={`Último registrado: ${v.currentKm.toLocaleString('pt-BR')} km. Necessário para calcular km/kWh.`}
      />
      <Field label="Local ou observações (opcional)" value={notes} onChangeText={setNotes} />
      {totalCents ? <PaymentChoice value={method} onChange={setMethod} /> : null}
    </Screen>
  );
}
