import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Between, Button, Card, Choice, ErrorBox, Field, Loading, Screen, T, Toggle } from '@/components/ui';
import { DateField, dateFromInput, parseDecimal, parseIntOrNull, PaymentChoice } from '@/components/finance/shared';
import { useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle } from '@/database/repositories/vehicles';
import { addFuel } from '@/database/repositories/vehicleCare';
import { pricePerLiterCents } from '@/domain/fuel';
import { formatShortDate, todayISO } from '@/domain/dates';
import { formatBRL, parseMoney, type PaymentMethod } from '@/domain/money';
import { FUEL_TYPE_LABEL, FUEL_TYPES, type FuelType } from '@/domain/vehicles';

const FUEL_OPTIONS = FUEL_TYPES.filter((f) => f !== 'eletricidade').map((f) => ({ value: f, label: FUEL_TYPE_LABEL[f] }));

export default function NovoAbastecimento() {
  const q = useQuery((db) => getActiveVehicle(db));
  const { run, error, setError } = useAction();
  const [date, setDate] = useState(formatShortDate(todayISO()));
  const [total, setTotal] = useState('');
  const [liters, setLiters] = useState('');
  const [odometer, setOdometer] = useState('');
  const [station, setStation] = useState('');
  const [fuel, setFuel] = useState<FuelType | null>(null);
  const [full, setFull] = useState(true);
  const [method, setMethod] = useState<PaymentMethod | null>(null);

  const v = q.data;
  useEffect(() => {
    if (v && fuel == null) setFuel(v.fuelType === 'flex' ? 'gasolina' : v.fuelType);
  }, [v, fuel]);

  if (!v) {
    return (
      <Screen title="Abastecimento" back>
        {q.loading ? <Loading /> : <ErrorBox message="Cadastre um veículo antes de registrar abastecimentos." />}
      </Screen>
    );
  }

  const totalCents = parseMoney(total);
  const litersNum = parseDecimal(liters);
  const ppl = totalCents && litersNum ? pricePerLiterCents(totalCents, litersNum) : null;

  const save = async () => {
    const iso = dateFromInput(date);
    if (!iso) return setError('Data inválida. Use dd/mm/aaaa.');
    if (!totalCents) return setError('Informe o valor pago');
    if (liters.trim() && (litersNum == null || litersNum <= 0)) return setError('Quantidade de litros inválida');
    const km = odometer.trim() ? parseIntOrNull(odometer) : null;
    const ok = await run(
      (db) =>
        addFuel(db, {
          vehicleId: v.id,
          date: iso,
          totalCents,
          liters: litersNum,
          odometerKm: km,
          station,
          fuelType: fuel,
          fullTank: full,
          paymentMethod: method,
        }),
      'Abastecimento registrado',
    );
    if (ok) router.back();
  };

  return (
    <Screen title="Novo abastecimento" subtitle={v.model} back footer={<Button label="Salvar" onPress={save} />}>
      <ErrorBox message={error} />
      <DateField label="Data" value={date} onChange={setDate} quick={['ontem', 'hoje']} />
      <Field label="Valor pago (R$)" value={total} onChangeText={setTotal} keyboardType="decimal-pad" placeholder="0,00" />
      <Field label="Litros" value={liters} onChangeText={setLiters} keyboardType="decimal-pad" placeholder="Ex.: 32,5" />
      {ppl != null ? (
        <Card>
          <Between>
            <T v="small">Preço por litro</T>
            <T v="bodyStrong">{formatBRL(ppl)}</T>
          </Between>
        </Card>
      ) : null}
      <Field
        label="Hodômetro (km)"
        value={odometer}
        onChangeText={setOdometer}
        keyboardType="number-pad"
        hint={`Último registrado: ${v.currentKm.toLocaleString('pt-BR')} km. Necessário para calcular o consumo.`}
      />
      <Field label="Posto (opcional)" value={station} onChangeText={setStation} />
      <Choice label="Combustível" options={FUEL_OPTIONS} value={fuel} onChange={setFuel} />
      <Toggle label="Tanque cheio" value={full} onChange={setFull} hint="Encher o tanque deixa a média de consumo mais precisa." />
      <PaymentChoice value={method} onChange={setMethod} />
    </Screen>
  );
}
