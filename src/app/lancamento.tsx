import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Choice, ErrorBox, Field, Notice, Screen } from '@/components/ui';
import { categoryLabel, DateField, dateFromInput, PaymentChoice } from '@/components/finance/shared';
import { useAction } from '@/state/useAction';
import { addEntry } from '@/database/repositories/finance';
import { formatShortDate, todayISO } from '@/domain/dates';
import { parseMoney, type PaymentMethod } from '@/domain/money';
import { EXPENSE_CATEGORIES } from '@/domain/voice/parser';

type Kind = 'receita' | 'despesa';

const EXPENSE_OPTIONS = EXPENSE_CATEGORIES.filter((c) => c !== 'combustivel').map((c) => ({ value: c as string, label: categoryLabel(c) }));
const INCOME_OPTIONS = [{ value: 'outras_receitas', label: categoryLabel('outras_receitas') }];

export default function Lancamento() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<Kind>(params.kind === 'receita' ? 'receita' : 'despesa');
  const [category, setCategory] = useState<string | null>(kind === 'receita' ? 'outras_receitas' : null);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(formatShortDate(todayISO()));
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [notes, setNotes] = useState('');
  const { run, error, setError } = useAction();

  const changeKind = (k: Kind) => {
    setKind(k);
    setCategory(k === 'receita' ? 'outras_receitas' : null);
  };

  const save = async () => {
    if (!category) return setError('Escolha a categoria');
    const cents = parseMoney(amount);
    if (cents == null || cents <= 0) return setError('Informe um valor maior que zero');
    const iso = dateFromInput(date);
    if (!iso) return setError('Data inválida. Use dd/mm/aaaa.');
    const ok = await run(
      (db) => addEntry(db, { kind, category, description, amountCents: cents, date: iso, paymentMethod: method, notes }),
      kind === 'receita' ? 'Receita registrada' : 'Despesa registrada',
    );
    if (ok) router.back();
  };

  return (
    <Screen title={kind === 'receita' ? 'Nova receita' : 'Nova despesa'} back footer={<Button label="Salvar" onPress={save} />}>
      <ErrorBox message={error} />
      <Choice
        options={[
          { value: 'despesa', label: 'Despesa' },
          { value: 'receita', label: 'Receita' },
        ]}
        value={kind}
        onChange={changeKind}
      />
      {kind === 'despesa' ? (
        <>
          <Choice label="Categoria" options={EXPENSE_OPTIONS} value={category} onChange={setCategory} />
          <Notice tone="blue">Combustível tem tela própria, que também calcula o consumo do carro.</Notice>
          <Button label="Registrar abastecimento" kind="secondary" icon="fuel" onPress={() => router.replace('/combustivel/novo')} />
        </>
      ) : (
        <>
          <Choice label="Categoria" options={INCOME_OPTIONS} value={category} onChange={setCategory} />
          <Notice tone="blue">Passagens e fretes entram sozinhos quando você registra o pagamento na viagem ou no frete.</Notice>
        </>
      )}
      <Field label="Descrição" value={description} onChangeText={setDescription} placeholder={kind === 'despesa' ? 'Ex.: Lavagem completa' : 'Ex.: Corrida avulsa'} />
      <Field label="Valor (R$)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0,00" />
      <DateField label="Data" value={date} onChange={setDate} quick={['ontem', 'hoje']} />
      <PaymentChoice value={method} onChange={setMethod} />
      <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
    </Screen>
  );
}
