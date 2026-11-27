import '@/services/location';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Crypto from 'expo-crypto';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createExpoDb } from '@/database/expoDb';
import { DatabaseProvider } from '@/database/DatabaseProvider';
import { prepareDatabase } from '@/database/openDatabase';
import { setIdGenerator } from '@/domain/ids';
import { AppProvider, useApp } from '@/state/AppContext';
import { ToastProvider } from '@/state/Toast';
import { LockGate } from '@/components/LockGate';
import { configureNotifications } from '@/services/notifications';

setIdGenerator(Crypto.randomUUID);
configureNotifications();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    prepareDatabase()
      .then(() => setReady(true))
      .catch((e: unknown) => {
        setFailure(e instanceof Error ? e.message : String(e));
        SplashScreen.hideAsync().catch(() => undefined);
      });
  }, []);

  // The provider reports init errors during render; defer the state change out of that render.
  const onDatabaseError = useCallback((e: Error) => {
    setTimeout(() => {
      setFailure(e.message);
      SplashScreen.hideAsync().catch(() => undefined);
    }, 0);
  }, []);

  if (failure) return <DatabaseError message={failure} />;
  if (!ready) return <Splash />;
  return (
    <SafeAreaProvider>
      <DatabaseProvider onError={onDatabaseError}>
        <DbBridge />
      </DatabaseProvider>
    </SafeAreaProvider>
  );
}

/** Shown if the protected database cannot be opened, instead of a blank screen. */
function DatabaseError({ message }: { message: string }) {
  return (
    <FatalScreen
      title="Não foi possível abrir seus dados"
      text="O banco de dados protegido não abriu. Feche e abra o app de novo. Se continuar, reinstale o app e restaure o último backup."
      detail={message}
    />
  );
}

/**
 * Any unexpected error in the app shows this screen instead of closing the app,
 * so the driver can send a print of the technical detail.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <FatalScreen title="Algo deu errado" text="O app encontrou um erro inesperado. Toque em Tentar de novo. Se continuar, mande um print desta tela." detail={error.message} onRetry={retry} />
  );
}

function FatalScreen({ title, text, detail, onRetry }: { title: string; text: string; detail: string; onRetry?: () => void }) {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#262B2F' }}>
      <Text style={{ color: '#F2F5F3', fontSize: 20, fontWeight: '700' }}>{title}</Text>
      <Text style={{ color: '#C9D1CC', fontSize: 15 }}>{text}</Text>
      <Text selectable style={{ color: '#9DA8A2', fontSize: 12 }}>
        Detalhe técnico: {detail}
      </Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={{ backgroundColor: '#17804A', borderRadius: 14, padding: 14, alignItems: 'center' }}>
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>Tentar de novo</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function DbBridge() {
  const sqlite = useSQLiteContext();
  const db = useMemo(() => createExpoDb(sqlite), [sqlite]);
  return (
    <AppProvider db={db}>
      <ToastProvider>
        <Themed />
      </ToastProvider>
    </AppProvider>
  );
}

function Themed() {
  const { colors, dark } = useApp();
  return (
    <LockGate>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface2 }, animation: 'slide_from_right' }} />
    </LockGate>
  );
}

function Splash() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#17804A' }}>
      <ActivityIndicator color="#FFFFFF" />
    </View>
  );
}
