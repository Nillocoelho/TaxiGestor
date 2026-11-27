import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/Icon';
import { useApp, useQuery } from '@/state/AppContext';
import { getDriver } from '@/database/repositories/settings';
import { getActiveVehicle } from '@/database/repositories/vehicles';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: { name: string; label: string; icon: IconName }[] = [
  { name: 'index', label: 'Início', icon: 'home' },
  { name: 'agenda', label: 'Agenda', icon: 'calendar' },
  { name: 'voz', label: 'Voz', icon: 'mic' },
  { name: 'fretes', label: 'Fretes', icon: 'box' },
  { name: 'financeiro', label: 'Financeiro', icon: 'wallet' },
];

export default function TabsLayout() {
  const setup = useQuery(async (db) => {
    const [driver, vehicle] = await Promise.all([getDriver(db), getActiveVehicle(db)]);
    return { ready: !!driver?.onboardingDone && !!vehicle };
  });
  if (setup.loading && !setup.data) return null;
  if (setup.data && !setup.data.ready) return <Redirect href="/onboarding" />;

  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      {TABS.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.label }} />
      ))}
    </Tabs>
  );
}

/** Bottom bar from the prototype: five tabs, voice in the middle with a raised green button. */
function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { colors: c } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, 10) }]}>
      {TABS.map((t) => {
        const focused = state.routes[state.index]?.name === t.name;
        const color = focused ? c.green : c.ink2;
        const onPress = () => {
          const route = state.routes.find((r) => r.name === t.name);
          if (route && !focused) navigateToTab(route.key);
        };
        if (t.name === 'voz') {
          return (
            <Pressable key={t.name} accessibilityRole="tab" accessibilityLabel="Assistente de voz" accessibilityState={{ selected: focused }} onPress={onPress} style={[styles.tab, { marginTop: -28 }]}>
              <View style={[styles.mic, { backgroundColor: c.green, borderColor: c.surface }]}>
                <Icon name="mic" color={c.onGreen} size={28} />
              </View>
              <Text style={[styles.label, { color }]}>{t.label}</Text>
            </Pressable>
          );
        }
        return (
          <Pressable key={t.name} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: focused }} onPress={onPress} style={styles.tab}>
            <Icon name={t.icon} color={color} />
            <Text style={[styles.label, { color }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, paddingHorizontal: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48, justifyContent: 'flex-end' },
  label: { fontSize: 11, fontWeight: '600' },
  mic: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', borderWidth: 4, elevation: 6 },
});
