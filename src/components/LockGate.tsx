import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppContext';
import { authenticateBiometric, biometricsEnabled, checkPin, hasPin } from '@/services/security';
import { BRAND, space } from '@/theme/theme';
import { Icon } from './Icon';
import { Button, T } from './ui';

/**
 * Shows the PIN screen on start and when the app returns after the auto-lock time.
 * Without a PIN configured it renders the app directly.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const { prefs } = useApp();
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking');
  const backgroundAt = useRef<number | null>(null);

  useEffect(() => {
    hasPin()
      .then((p) => setState(p ? 'locked' : 'open'))
      .catch(() => setState('open'))
      .finally(() => SplashScreen.hideAsync().catch(() => undefined));
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'background') backgroundAt.current = Date.now();
      if (s === 'active' && backgroundAt.current) {
        const away = Date.now() - backgroundAt.current;
        backgroundAt.current = null;
        if (away >= prefs.autoLockMinutes * 60_000 && (await hasPin())) setState('locked');
      }
    });
    return () => sub.remove();
  }, [prefs.autoLockMinutes]);

  if (state === 'checking') return null;
  return (
    <>
      {children}
      {state === 'locked' ? <LockScreen onUnlock={() => setState('open')} /> : null}
    </>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { colors: c } = useApp();
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [bio, setBio] = useState(false);

  const tryBio = useCallback(async () => {
    if (await authenticateBiometric().catch(() => false)) onUnlock();
  }, [onUnlock]);

  useEffect(() => {
    biometricsEnabled().then((on) => {
      setBio(on);
      if (on) tryBio();
    });
  }, [tryBio]);

  const press = async (d: string) => {
    if (d === '⌫') return setPin((p) => p.slice(0, -1));
    const next = (pin + d).slice(0, 8);
    setPin(next);
    if (next.length >= 4) {
      const r = await checkPin(next);
      if (r.ok) return onUnlock();
      if (next.length === 8 || r.waitSeconds > 0) {
        setPin('');
        setMsg(r.waitSeconds > 0 ? `Muitas tentativas. Aguarde ${r.waitSeconds} segundos.` : 'PIN incorreto');
      }
    }
  };

  return (
    <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: c.graphite, alignItems: 'center', justifyContent: 'center', gap: space.xl }]}>
      <Icon name="lock" color={c.onGraphite} size={40} />
      <T v="title" color={c.onGraphite}>
        {BRAND.name}
      </T>
      <View style={{ flexDirection: 'row', gap: 14 }} accessibilityLabel={`${pin.length} dígitos digitados`}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
          <View key={i} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i < pin.length ? c.green : c.graphiteMuted }} />
        ))}
      </View>
      {msg ? (
        <T v="small" color={c.orange}>
          {msg}
        </T>
      ) : (
        <T v="small" color={c.graphiteMuted}>
          Digite seu PIN
        </T>
      )}
      <View style={{ width: 280, flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) =>
          d === '' ? (
            <View key={i} style={styles.key} />
          ) : (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={d === '⌫' ? 'Apagar' : d}
              onPress={() => press(d)}
              style={({ pressed }) => [styles.key, { backgroundColor: pressed ? c.green : c.surface2 + '22' }]}>
              <Text style={{ color: c.onGraphite, fontSize: 26, fontWeight: '600' }}>{d}</Text>
            </Pressable>
          ),
        )}
      </View>
      {bio ? <Button label="Usar biometria" kind="ghost" onPress={tryBio} /> : null}
      <T v="small" color={c.graphiteMuted} style={{ textAlign: 'center', paddingHorizontal: space.xl }}>
        Esqueceu o PIN? Restaure um backup após reinstalar o app.
      </T>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  key: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
});
