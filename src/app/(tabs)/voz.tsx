import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Linking, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Icon } from '@/components/Icon';
import { Button, Card, Choice, ErrorBox, Field, IconButton, Notice, Pill, Row, Screen, Stack, T } from '@/components/ui';
import { useApp } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { createDeviceSpeechProvider, speak } from '@/services/speech';
import { executePlan, MISSING_LABEL, planCommand, type ExecChoices, type VoicePlan } from '@/services/voiceAssistant';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, INTENT_LABEL, parseCommand, type CommandEntities, type ExpenseCategory, type ParsedCommand } from '@/domain/voice/parser';
import { parseBRDate, parseTimeInput, todayISO } from '@/domain/dates';
import { parseMoney } from '@/domain/money';
import { radius, space } from '@/theme/theme';

const EXAMPLES = [
  'Agende Dona Maria amanhã às 7 por 40 reais',
  'Quanto ganhei hoje?',
  'Quantas vagas na viagem das sete?',
  'Abasteci cento e cinquenta reais',
  'Quais passageiros ainda não pagaram?',
  'Abra a rota da próxima viagem',
];

type Confirm = Extract<VoicePlan, { type: 'confirmar' }>;

export default function Voice() {
  const { db, prefs, colors: c } = useApp();
  const { run, error, setError } = useAction();
  const provider = useMemo(() => createDeviceSpeechProvider(), []);
  const [avail, setAvail] = useState<{ ok: boolean; reason?: string; offline: boolean } | null>(null);
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ParsedCommand | null>(null);
  const [plan, setPlan] = useState<VoicePlan | null>(null);
  const [choices, setChoices] = useState<ExecChoices>({});
  const [extra, setExtra] = useState<Partial<Record<keyof CommandEntities, string>>>({});
  const [done, setDone] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    provider.isAvailable().then(setAvail);
    return () => provider.stop();
  }, [provider]);

  const interpret = async (cmd: ParsedCommand) => {
    setThinking(true);
    setError(null);
    try {
      const p = await planCommand(db, cmd);
      setParsed(cmd);
      setPlan(p);
      setChoices({});
      setExtra({});
      if (p.type === 'resposta' && prefs.voiceFeedback) speak(p.speak);
      if (p.type === 'erro' && prefs.voiceFeedback) speak(p.message);
    } finally {
      setThinking(false);
    }
  };

  const submit = async (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    setDone(null);
    await interpret(parseCommand(t, todayISO()));
  };

  const startListening = async () => {
    if (listening) {
      provider.stop();
      return;
    }
    reset();
    setPartial('');
    setListening(true);
    await provider.start({
      onPartial: setPartial,
      onFinal: (t) => {
        setListening(false);
        setPartial('');
        setText(t);
        provider.stop();
        submit(t);
      },
      onError: (m) => {
        setListening(false);
        setError(m);
      },
      onEnd: () => setListening(false),
    });
  };

  const reset = () => {
    setParsed(null);
    setPlan(null);
    setChoices({});
    setExtra({});
    setDone(null);
    setError(null);
  };

  const applyExtra = async () => {
    if (!parsed || plan?.type !== 'confirmar') return;
    const merged: CommandEntities = { ...plan.entities };
    for (const [k, v] of Object.entries(extra) as [keyof CommandEntities, string][]) {
      if (!v?.trim()) continue;
      const s = v.trim();
      if (k === 'date') {
        const d = parseBRDate(s);
        if (!d) return setError('Data inválida. Use dd/mm');
        merged.date = d;
      } else if (k === 'time') {
        const t = parseTimeInput(s);
        if (!t) return setError('Horário inválido. Use 07:00');
        merged.time = t;
      } else if (k === 'amountCents') {
        const m = parseMoney(s);
        if (m == null || m <= 0) return setError('Valor inválido');
        merged.amountCents = m;
      } else if (k === 'km' || k === 'liters') {
        const n = Number(s.replace(',', '.'));
        if (!Number.isFinite(n) || n <= 0) return setError('Número inválido');
        merged[k] = n;
      } else if (k === 'category') {
        merged.category = s as ExpenseCategory;
      } else if (k === 'name' || k === 'destination') {
        merged[k] = s;
      }
    }
    const missing = plan.missing.filter((m) => merged[m] === undefined);
    await interpret({ ...parsed, entities: merged, missing });
  };

  const confirm = async (p: Confirm) => {
    const out = await run((d) => executePlan(d, p, choices), undefined);
    if (out) {
      setDone(out.message);
      setPlan(null);
      if (prefs.voiceFeedback) speak(out.message);
      // Records created by voice with placeholder data open their form to be completed.
      if (out.route) router.push(out.route as never);
    }
  };

  return (
    <Screen title="Assistente de voz" subtitle="Fale ou digite">
      <View style={{ alignItems: 'center', gap: space.md, paddingTop: space.md }}>
        <MicButton listening={listening} disabled={avail?.ok === false} onPress={startListening} />
        {listening ? (
          <T v="bodyStrong" color={c.green} style={{ textAlign: 'center' }}>
            ● Ouvindo… microfone ligado
          </T>
        ) : (
          <T v="small" style={{ textAlign: 'center' }}>
            Toque e fale. Use com o carro parado.
          </T>
        )}
        {partial ? (
          <T style={{ fontStyle: 'italic', textAlign: 'center' }}>“{partial}”</T>
        ) : null}
      </View>

      {avail && !avail.ok ? <Notice>{avail.reason ?? 'Reconhecimento de voz indisponível. Use o campo de texto.'}</Notice> : null}
      {avail?.ok ? (
        <T v="small" style={{ textAlign: 'center' }}>
          {avail.offline ? 'Este celular reconhece voz sem internet.' : 'O reconhecimento de voz deste celular pode precisar de internet.'}
        </T>
      ) : null}

      <Row>
        <View style={{ flex: 1 }}>
          <Field label="Ou digite um comando" value={text} onChangeText={setText} placeholder="Ex.: Quanto ganhei hoje?" />
        </View>
        <View style={{ paddingTop: 26 }}>
          <IconButton icon="send" label="Enviar comando" tone="green" onPress={() => submit(text)} />
        </View>
      </Row>

      {!plan && !done ? (
        <View style={styles.examples}>
          {EXAMPLES.map((e) => (
            <Pressable
              key={e}
              accessibilityRole="button"
              onPress={() => setText(e)}
              style={[styles.example, { borderColor: c.line, backgroundColor: c.surface }]}>
              <T v="small" color={c.ink}>
                {e}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}

      <ErrorBox message={error} />
      {thinking ? <T v="small">Pensando…</T> : null}

      {parsed && plan ? (
        <Card>
          <T v="label">Você disse</T>
          <T v="bodyStrong" style={{ fontStyle: 'italic' }}>
            “{parsed.text}”
          </T>
        </Card>
      ) : null}

      {plan?.type === 'resposta' ? (
        <Card>
          <T v="title">{plan.title}</T>
          {plan.lines.map((l, i) => (
            <T key={i}>{l}</T>
          ))}
          {plan.links?.map((l) => (
            <Button key={l.url} label={l.label} icon="route" onPress={() => Linking.openURL(l.url)} />
          ))}
          <Button label="Novo comando" kind="secondary" onPress={reset} />
        </Card>
      ) : null}

      {plan?.type === 'erro' ? (
        <Card>
          <Notice>{plan.message}</Notice>
          {plan.action ? <Button label={plan.action.label} onPress={() => router.push(plan.action!.route as never)} /> : null}
          <Button label="Novo comando" kind="secondary" onPress={reset} />
        </Card>
      ) : null}

      {plan?.type === 'confirmar' ? (
        <ConfirmCard plan={plan} choices={choices} setChoices={setChoices} extra={extra} setExtra={setExtra} onApply={applyExtra} onCancel={reset} onConfirm={() => confirm(plan)} />
      ) : null}

      {done ? (
        <Card style={{ borderColor: c.green }}>
          <Row>
            <Icon name="check" color={c.green} />
            <T v="bodyStrong" style={{ flex: 1 }}>
              {done}
            </T>
            <Pill label="Salvo" tone="green" />
          </Row>
          <Button
            label="Novo comando"
            kind="secondary"
            onPress={() => {
              reset();
              setText('');
            }}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

function ConfirmCard({
  plan,
  choices,
  setChoices,
  extra,
  setExtra,
  onApply,
  onCancel,
  onConfirm,
}: {
  plan: Confirm;
  choices: ExecChoices;
  setChoices: (c: ExecChoices) => void;
  extra: Partial<Record<keyof CommandEntities, string>>;
  setExtra: (e: Partial<Record<keyof CommandEntities, string>>) => void;
  onApply: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const c = useApp().colors;
  const needsCustomer = !!plan.customerChoices && !choices.customer;
  const needsSeat = !!plan.seatChoices && !choices.seat;
  const needsRes = !!plan.reservationChoices && !choices.reservationId;
  const blocked = plan.missing.length > 0 || needsCustomer || needsSeat || needsRes;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label">Entendi assim</T>
        <Pill label={INTENT_LABEL[plan.intent]} tone="blue" />
      </Row>
      {plan.fields.map((f, i) => (
        <View key={`${f.label}-${i}`} style={[styles.field, { borderBottomColor: c.line }]}>
          <T v="small" style={{ flex: 1 }}>
            {f.label}
          </T>
          <T v="bodyStrong" color={f.warn ? c.orange : c.ink} style={{ flex: 2, textAlign: 'right' }}>
            {f.value}
          </T>
        </View>
      ))}

      {plan.missing.length ? (
        <Stack>
          <T v="label">Falta informar</T>
          {plan.missing.map((m) =>
            m === 'category' ? (
              <Choice
                key={m}
                label={MISSING_LABEL[m]}
                options={EXPENSE_CATEGORIES.map((k) => ({ value: k, label: EXPENSE_CATEGORY_LABEL[k] }))}
                value={(extra.category as ExpenseCategory) ?? null}
                onChange={(v) => setExtra({ ...extra, category: v })}
              />
            ) : m === 'seat' ? null : (
              <Field
                key={m}
                label={MISSING_LABEL[m] ?? m}
                value={extra[m] ?? ''}
                onChangeText={(s) => setExtra({ ...extra, [m]: s })}
                keyboardType={m === 'amountCents' || m === 'km' || m === 'liters' ? 'decimal-pad' : m === 'date' || m === 'time' ? 'numbers-and-punctuation' : 'default'}
              />
            ),
          )}
          {plan.missing.some((m) => m !== 'seat') ? <Button label="Atualizar" kind="secondary" onPress={onApply} /> : null}
        </Stack>
      ) : null}

      {plan.customerChoices ? (
        <Picker
          title="Quem é o passageiro?"
          items={plan.customerChoices.map((ch) => ({ id: ch.id, label: ch.label, detail: ch.detail }))}
          selected={choices.customer ? ('newName' in choices.customer ? 'novo' : choices.customer.id) : null}
          onPick={(id) => setChoices({ ...choices, customer: plan.customerChoices!.find((x) => x.id === id)!.value })}
        />
      ) : null}
      {plan.seatChoices ? (
        <Picker
          title="Qual banco?"
          items={plan.seatChoices.map((ch) => ({ id: ch.id, label: ch.label }))}
          selected={choices.seat ?? null}
          onPick={(id) => setChoices({ ...choices, seat: plan.seatChoices!.find((x) => x.id === id)!.value })}
        />
      ) : null}
      {plan.reservationChoices ? (
        <Picker
          title="Qual reserva?"
          items={plan.reservationChoices.map((ch) => ({ id: ch.id, label: ch.label, detail: ch.detail }))}
          selected={choices.reservationId ?? null}
          onPick={(id) => setChoices({ ...choices, reservationId: id })}
        />
      ) : null}

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Corrigir" kind="secondary" onPress={onCancel} style={{ flex: 1 }} />
        <Button label="Confirmar" onPress={onConfirm} disabled={blocked} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

function Picker({ title, items, selected, onPick }: { title: string; items: { id: string; label: string; detail?: string }[]; selected: string | null; onPick: (id: string) => void }) {
  const c = useApp().colors;
  return (
    <Stack gap={space.sm}>
      <T v="label">{title}</T>
      {items.map((it) => {
        const on = it.id === selected;
        return (
          <Pressable
            key={it.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(it.id)}
            style={[styles.option, { borderColor: on ? c.green : c.line, backgroundColor: on ? c.greenSoft : c.surface }]}>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{it.label}</T>
              {it.detail ? <T v="small">{it.detail}</T> : null}
            </View>
            {on ? <Icon name="check" color={c.green} /> : null}
          </Pressable>
        );
      })}
    </Stack>
  );
}

function MicButton({ listening, disabled, onPress }: { listening: boolean; disabled: boolean; onPress: () => void }) {
  const c = useApp().colors;
  const [pulse] = useState(() => new Animated.Value(0));
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
  }, []);

  useEffect(() => {
    if (!listening || reduce) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [listening, reduce, pulse]);

  return (
    <View style={{ width: 160, height: 160, alignItems: 'center', justifyContent: 'center' }}>
      {listening ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              borderColor: c.green,
              opacity: reduce ? 0.6 : pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
              transform: [{ scale: reduce ? 1.1 : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.18] }) }],
            },
          ]}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={listening ? 'Parar de ouvir' : 'Tocar para falar'}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [styles.mic, { backgroundColor: c.green, opacity: disabled ? 0.4 : pressed ? 0.85 : 1 }]}>
        <Icon name={listening ? 'stop' : 'mic'} color={c.onGreen} size={48} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  mic: { width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  ring: { position: 'absolute', width: 156, height: 156, borderRadius: 78, borderWidth: 3 },
  examples: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  example: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 },
  field: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1.5, borderRadius: radius.md, padding: space.md, minHeight: 52 },
});
