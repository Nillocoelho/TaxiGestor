import '@/services/location';
import { Suspense, useMemo } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Crypto from 'expo-crypto';
import { SQLiteProvider, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createExpoDb, DATABASE_NAME } from '@/database/expoDb';
import { migrate } from '@/database/migrations';
import { setIdGenerator } from '@/domain/ids';
import { AppProvider, useApp } from '@/state/AppContext';
import { ToastProvider } from '@/state/Toast';
import { LockGate } from '@/components/LockGate';
import { configureNotifications } from '@/services/notifications';

setIdGenerator(Crypto.randomUUID);
configureNotifications();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

async function initDatabase(sqlite: SQLiteDatabase) {
  await sqlite.execAsync('PRAGMA journal_mode = WAL;');
  await migrate(createExpoDb(sqlite));
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <Suspense fallback={<Splash />}>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase} useSuspense>
          <DbBridge />
        </SQLiteProvider>
      </Suspense>
    </SafeAreaProvider>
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
