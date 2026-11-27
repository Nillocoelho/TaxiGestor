import '@/services/location';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Crypto from 'expo-crypto';
import { SQLiteProvider, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createExpoDb, DATABASE_NAME } from '@/database/expoDb';
import { migrate } from '@/database/migrations';
import { prepareDatabase, unlockConnection } from '@/database/openDatabase';
import { setIdGenerator } from '@/domain/ids';
import { AppProvider, useApp } from '@/state/AppContext';
import { ToastProvider } from '@/state/Toast';
import { LockGate } from '@/components/LockGate';
import { configureNotifications } from '@/services/notifications';

setIdGenerator(Crypto.randomUUID);
configureNotifications();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

async function initDatabase(sqlite: SQLiteDatabase) {
  // The key must be the first statement on the connection.
  await unlockConnection(sqlite);
  await sqlite.execAsync('PRAGMA journal_mode = WAL;');
  await migrate(createExpoDb(sqlite));
}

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

  if (failure) return <DatabaseError message={failure} />;
  if (!ready) return <Splash />;
  return (
    <SafeAreaProvider>
      <Suspense fallback={<Splash />}>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase} onError={(e) => setFailure(e.message)} useSuspense>
          <DbBridge />
        </SQLiteProvider>
      </Suspense>
    </SafeAreaProvider>
  );
}

/** Shown if the protected database cannot be opened, instead of a blank screen. */
function DatabaseError({ message }: { message: string }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#262B2F' }}>
      <Text style={{ color: '#F2F5F3', fontSize: 20, fontWeight: '700' }}>Não foi possível abrir seus dados</Text>
      <Text style={{ color: '#C9D1CC', fontSize: 15 }}>
        O banco de dados protegido não abriu. Feche e abra o app de novo. Se continuar, reinstale o app e restaure o último backup.
      </Text>
      <Text selectable style={{ color: '#9DA8A2', fontSize: 12 }}>
        Detalhe técnico: {message}
      </Text>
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
