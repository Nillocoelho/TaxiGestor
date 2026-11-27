import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useApp, useColors } from '@/state/AppContext';
import { radius, space, TOUCH, type as t } from '@/theme/theme';
import { Icon, type IconName } from './Icon';

// ---- Text --------------------------------------------------------------------

type TextVariant = keyof typeof t;

export function T({
  children,
  v = 'body',
  color,
  style,
  numberOfLines,
  selectable,
}: {
  children: ReactNode;
  v?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  selectable?: boolean;
}) {
  const c = useColors();
  const muted = v === 'label' || v === 'small' || v === 'tiny';
  return (
    <Text
      numberOfLines={numberOfLines}
      selectable={selectable}
      style={[t[v], { color: color ?? (muted && v !== 'tiny' ? c.ink2 : c.ink), fontVariant: ['tabular-nums'] }, style]}>
      {children}
    </Text>
  );
}

// ---- Layout --------------------------------------------------------------------

/** Page with header, optional back button and scrollable body. */
export function Screen({
  title,
  subtitle,
  back,
  right,
  children,
  scroll = true,
  footer,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
}) {
  const c = useColors();
  const body = scroll ? (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.body, { flex: 1 }]}>{children}</View>
  );
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.surface2 }}>
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1 }}>
          {back && <IconButton icon="back" label="Voltar" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
          <View style={{ flex: 1 }}>
            <T v="title" numberOfLines={1}>
              {title}
            </T>
            {subtitle ? (
              <T v="small" numberOfLines={1}>
                {subtitle}
              </T>
            ) : null}
          </View>
        </View>
        {right}
      </View>
      {body}
      {footer ? <View style={[styles.footer, { borderTopColor: c.line, backgroundColor: c.surface }]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  const c = useColors();
  const base = [styles.card, { backgroundColor: c.surface, borderColor: c.line }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

export const Row = ({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
);

export const Between = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }, style]}>{children}</View>
);

export const Stack = ({ children, gap = space.md, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ gap }, style]}>{children}</View>
);

export function SectionLabel({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <Between style={{ marginTop: space.sm }}>
      <T v="label">{children}</T>
      {right}
    </Between>
  );
}

// ---- Buttons --------------------------------------------------------------------

type ButtonKind = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors: c, prefs } = useApp();
  const [busy, setBusy] = useState(false);
  const bg = { primary: c.green, secondary: c.surface2, danger: c.redSoft, ghost: 'transparent' }[kind];
  const fg = { primary: c.onGreen, secondary: c.ink, danger: c.red, ghost: c.green }[kind];
  const isBusy = loading || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || isBusy, busy: isBusy }}
      disabled={disabled || isBusy}
      onPress={async () => {
        if (prefs.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        const r = onPress();
        if (r instanceof Promise) {
          setBusy(true);
          try {
            await r;
          } finally {
            setBusy(false);
          }
        }
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: kind === 'secondary' ? c.line : 'transparent', opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}>
      {isBusy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} size={20} /> : null}
      <Text style={[t.bodyStrong, { color: fg, textAlign: 'center' }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, tone }: { icon: IconName; label: string; onPress: () => void; tone?: 'green' }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: tone === 'green' ? c.green : c.surface, borderColor: tone === 'green' ? c.green : c.line, opacity: pressed ? 0.8 : 1 },
      ]}>
      <Icon name={icon} color={tone === 'green' ? c.onGreen : c.ink} />
    </Pressable>
  );
}

// ---- Pills & stats ----------------------------------------------------------------

export type Tone = 'green' | 'blue' | 'orange' | 'red' | 'neutral';

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const c = useColors();
  const map = {
    green: [c.greenSoft, c.green],
    blue: [c.blueSoft, c.blue],
    orange: [c.orangeSoft, c.orange],
    red: [c.redSoft, c.red],
    neutral: [c.surface2, c.ink2],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg, borderColor: tone === 'neutral' ? c.line : bg }]}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: fg }} />
      <Text style={[t.tiny, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Kpi({ label, value, color }: { label: string; value: string; color?: string }) {
  const c = useColors();
  return (
    <View style={[styles.kpi, { backgroundColor: c.surface, borderColor: c.line }]}>
      <T v="label" numberOfLines={1}>
        {label}
      </T>
      <T v="title" color={color} numberOfLines={1} style={{ fontSize: 19 }}>
        {value}
      </T>
    </View>
  );
}

export const KpiGrid = ({ children }: { children: ReactNode }) => <View style={styles.kpiGrid}>{children}</View>;

export function KeyValue({ items }: { items: [string, ReactNode][] }) {
  return (
    <Stack gap={space.sm}>
      {items.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', gap: space.md }}>
          <T v="small" style={{ width: 118 }}>
            {k}
          </T>
          <View style={{ flex: 1 }}>{typeof v === 'string' || typeof v === 'number' ? <T v="bodyStrong" selectable>{v}</T> : v}</View>
        </View>
      ))}
    </Stack>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
  icon,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  icon?: IconName;
}) {
  const c = useColors();
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.listItem, { borderBottomColor: c.line, opacity: pressed ? 0.7 : 1 }]}>
      {icon ? <Icon name={icon} color={c.green} /> : null}
      <View style={{ flex: 1 }}>
        <T v="bodyStrong" numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T v="small" numberOfLines={2}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron" color={c.ink2} size={18} /> : null)}
    </Pressable>
  );
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xl, paddingHorizontal: space.md, gap: space.sm }}>
      <T v="bodyStrong" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {text ? (
        <T v="small" style={{ textAlign: 'center' }}>
          {text}
        </T>
      ) : null}
      {action}
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ padding: space.xl, alignItems: 'center' }}>
      <ActivityIndicator color={c.green} />
    </View>
  );
}

export function ErrorBox({ message }: { message: string | null | undefined }) {
  const c = useColors();
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: c.redSoft }]}>
      <Icon name="alert" color={c.red} size={18} />
      <T v="small" color={c.red} style={{ flex: 1 }}>
        {message}
      </T>
    </View>
  );
}

export function Notice({ children, tone = 'orange' }: { children: ReactNode; tone?: 'orange' | 'green' | 'blue' }) {
  const c = useColors();
  const [bg, fg] = { orange: [c.orangeSoft, c.orange], green: [c.greenSoft, c.green], blue: [c.blueSoft, c.blue] }[tone];
  return (
    <View style={[styles.notice, { backgroundColor: bg }]}>
      <T v="small" color={fg} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

// ---- Inputs --------------------------------------------------------------------

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  hint,
  error,
  autoFocus,
  secureTextEntry,
  maxLength,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  hint?: string;
  error?: string | null;
  autoFocus?: boolean;
  secureTextEntry?: boolean;
  maxLength?: number;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T v="small" color={c.ink} style={{ fontWeight: '600' }}>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.ink2}
        keyboardType={keyboardType}
        multiline={multiline}
        autoFocus={autoFocus}
        secureTextEntry={secureTextEntry}
        maxLength={maxLength}
        autoCapitalize={autoCapitalize}
        style={[
          styles.input,
          { backgroundColor: c.surface, borderColor: error ? c.red : c.line, color: c.ink },
          multiline && { minHeight: 88, textAlignVertical: 'top' },
        ]}
      />
      {error ? (
        <T v="small" color={c.red}>
          {error}
        </T>
      ) : hint ? (
        <T v="small">{hint}</T>
      ) : null}
    </View>
  );
}

/** Horizontal chips for picking one option. */
export function Choice<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: readonly { value: V; label: string }[];
  value: V | null;
  onChange: (v: V) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <T v="small" color={c.ink} style={{ fontWeight: '600' }}>
          {label}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(o.value)}
              style={[styles.chip, { backgroundColor: on ? c.graphite : c.surface, borderColor: on ? c.graphite : c.line }]}>
              <Text style={[t.small, { color: on ? c.onGraphite : c.ink, fontWeight: '600' }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Segmented control, used for period filters. */
export function Segmented<V extends string>({ options, value, onChange }: { options: readonly { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const c = useColors();
  return (
    <View style={[styles.segmented, { backgroundColor: c.surface, borderColor: c.line }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, on && { backgroundColor: c.graphite }]}>
            <Text style={[t.small, { fontWeight: '600', color: on ? c.onGraphite : c.ink2 }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}>
      <View style={{ flex: 1 }}>
        <T v="bodyStrong">{label}</T>
        {hint ? <T v="small">{hint}</T> : null}
      </View>
      <View style={[styles.switchTrack, { backgroundColor: value ? c.green : c.seatFree }]}>
        <View style={[styles.switchThumb, { backgroundColor: c.surface, alignSelf: value ? 'flex-end' : 'flex-start' }]} />
      </View>
    </Pressable>
  );
}

// ---- Bottom sheet & confirm ---------------------------------------------------------

export function Sheet({ visible, onClose, children, title }: { visible: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: c.overlay }} onPress={onClose} accessibilityLabel="Fechar" />
      <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + space.lg }]}>
        <View style={[styles.grab, { backgroundColor: c.line }]} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md }}>
          {title ? <T v="big">{title}</T> : null}
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** In-app confirmation for destructive actions (never a system alert). */
export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  danger = true,
  children,
}: {
  visible: boolean;
  title: string;
  message: string;
  children?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  danger?: boolean;
}) {
  return (
    <Sheet visible={visible} onClose={onCancel} title={title}>
      <T>{message}</T>
      {children}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Voltar" kind="secondary" onPress={onCancel} style={{ flex: 1 }} />
        <Button label={confirmLabel} kind={danger ? 'danger' : 'primary'} onPress={onConfirm} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, gap: space.sm },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.md },
  footer: { padding: space.lg, borderTopWidth: StyleSheet.hairlineWidth, gap: space.sm },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md + 2, gap: space.sm },
  button: { minHeight: TOUCH, borderRadius: radius.md, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, borderWidth: 1 },
  iconButton: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, alignSelf: 'flex-start' },
  kpi: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: radius.md + 2, padding: space.md, gap: 2 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm + 2 },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: TOUCH },
  notice: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md },
  input: { minHeight: TOUCH, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 16 },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9, minHeight: 40, justifyContent: 'center' },
  segmented: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 3 },
  segment: { flex: 1, borderRadius: 9, paddingVertical: 9, alignItems: 'center' },
  switchTrack: { width: 52, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center' },
  switchThumb: { width: 24, height: 24, borderRadius: 12 },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: space.lg + 2, paddingTop: space.sm, maxHeight: '88%' },
  grab: { width: 42, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: space.md },
});
