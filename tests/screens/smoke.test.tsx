/**
 * Renders every screen against a real SQLite database seeded with example data,
 * to catch crashes that type checking cannot see. Device features are mocked.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { dbWithCar } from '../helpers/testDb';
import type { Db } from '@/database/db';
import { AppProvider } from '@/state/AppContext';
import { ToastProvider } from '@/state/Toast';
import { createCustomer } from '@/database/repositories/customers';
import { createTrip } from '@/database/repositories/trips';
import { createReservation, getReservation } from '@/database/repositories/reservations';
import { registerPayment, addEntry } from '@/database/repositories/finance';
import { createDelivery } from '@/database/repositories/deliveries';
import { addFuel, addMaintenance } from '@/database/repositories/vehicleCare';
import { saveDriver } from '@/database/repositories/settings';
import { todayISO, addDays } from '@/domain/dates';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const React = jest.requireActual('react');
  const Pass = ({ children }: { children?: ReactNode }) => React.createElement(React.Fragment, null, children);
  const Tabs = Object.assign(Pass, { Screen: () => null });
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
    useLocalSearchParams: () => mockParams,
    useFocusEffect: jest.fn(),
    Redirect: () => null,
    Link: Pass,
    Stack: Object.assign(Pass, { Screen: () => null }),
    Tabs,
  };
});
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  hasStartedLocationUpdatesAsync: jest.fn(async () => false),
  startLocationUpdatesAsync: jest.fn(),
  stopLocationUpdatesAsync: jest.fn(),
  Accuracy: { High: 4 },
}));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: false })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: false })),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(),
  AndroidImportance: { HIGH: 6 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock('expo-local-authentication', () => ({ hasHardwareAsync: jest.fn(async () => false), isEnrolledAsync: jest.fn(async () => false), authenticateAsync: jest.fn() }));
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: { isRecognitionAvailable: () => true, supportsOnDeviceRecognition: () => false, addListener: () => ({ remove() {} }) },
}));
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn() }));
jest.mock('expo-file-system', () => ({ File: jest.fn(), Directory: jest.fn(), Paths: { document: 'doc', cache: 'cache' } }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn(async () => true) }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(async () => undefined), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(n), randomUUID: () => 'x' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-constants', () => ({ expoConfig: { version: '0.1.0' } }));

const today = todayISO();
let db: Db;
let ids: { trip: string; maria: string; reservation: string; delivery: string; vehicle: string };

beforeAll(async () => {
  const s = await dbWithCar();
  db = s.db;
  await saveDriver(db, { name: 'João Silva', onboardingDone: true });
  const maria = await createCustomer(db, { name: 'Maria Souza', nickname: 'Dona Maria', phone: '83988001122' });
  const trip = await createTrip(db, { date: today, departureTime: '23:30', origin: 'João Pessoa', destination: 'Campina Grande' });
  await createTrip(db, { date: addDays(today, 1), departureTime: '07:00', origin: 'João Pessoa', destination: 'Campina Grande' });
  const reservation = await createReservation(db, { tripId: trip, customerId: maria, seatKey: 'fd', fareCents: 4000, pickupAddress: 'Rua A, 10' });
  await registerPayment(db, { reservationId: reservation, amountCents: 1500, method: 'pix', date: today, idempotencyKey: 'k' });
  const delivery = await createDelivery(db, { senderName: 'Loja', description: '2 caixas', quantity: 2, dropoffAddress: 'Mangabeira', date: today, priceCents: 5000, tripId: trip });
  await addFuel(db, { vehicleId: s.vehicleId, date: today, totalCents: 15000, liters: 25, odometerKm: 10300, fullTank: true });
  await addMaintenance(db, { vehicleId: s.vehicleId, date: today, odometerKm: 10300, category: 'troca_oleo', costCents: 25000, nextKm: 20300 });
  await addEntry(db, { kind: 'despesa', category: 'lavagem', amountCents: 2000, date: today });
  ids = { trip, maria, reservation, delivery, vehicle: s.vehicleId };
});

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <AppProvider db={db}>
        <ToastProvider>{children}</ToastProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

/* eslint-disable @typescript-eslint/no-require-imports */
const SCREENS: [string, () => React.ComponentType, () => Record<string, string>, RegExp][] = [
  ['Início', () => require('@/app/(tabs)/index').default, () => ({}), /Corolla Hybrid/],
  ['Agenda', () => require('@/app/(tabs)/agenda').default, () => ({}), /Campina Grande/],
  ['Voz', () => require('@/app/(tabs)/voz').default, () => ({}), /comando/i],
  ['Fretes', () => require('@/app/(tabs)/fretes').default, () => ({}), /2 caixas/],
  ['Financeiro', () => require('@/app/(tabs)/financeiro').default, () => ({}), /Saldo operacional/],
  ['Viagem', () => require('@/app/viagem/[id]').default, () => ({ id: ids.trip }), /Campina Grande/],
  ['Editar viagem', () => require('@/app/viagem/editar').default, () => ({ id: ids.trip }), /Destino/],
  ['Nova reserva', () => require('@/app/reserva/editar').default, () => ({ tripId: ids.trip, seat: 'te' }), /Passageiro|Cliente/],
  ['Editar reserva', () => require('@/app/reserva/editar').default, () => ({ id: ids.reservation }), /Maria Souza/],
  ['Clientes', () => require('@/app/clientes/index').default, () => ({}), /Maria Souza/],
  ['Cliente', () => require('@/app/clientes/[id]').default, () => ({ id: ids.maria }), /Maria Souza/],
  ['Editar cliente', () => require('@/app/clientes/editar').default, () => ({ id: ids.maria }), /Nome/],
  ['Frete', () => require('@/app/frete/[id]').default, () => ({ id: ids.delivery }), /2 caixas/],
  ['Editar frete', () => require('@/app/frete/editar').default, () => ({ id: ids.delivery }), /Descri/],
  ['Lançamento', () => require('@/app/lancamento').default, () => ({ kind: 'despesa' }), /Categoria/],
  ['Relatórios', () => require('@/app/relatorios').default, () => ({}), /Exportar CSV/],
  ['Combustível', () => require('@/app/combustivel/index').default, () => ({}), /Abastecimento|abastecimento/],
  ['Novo abastecimento', () => require('@/app/combustivel/novo').default, () => ({}), /Tanque cheio/],
  ['Nova recarga', () => require('@/app/recarga/nova').default, () => ({}), /kWh/],
  ['Manutenção', () => require('@/app/manutencao/index').default, () => ({}), /Troca de óleo/],
  ['Nova manutenção', () => require('@/app/manutencao/nova').default, () => ({}), /Próxima manutenção/],
  ['Quilometragem', () => require('@/app/quilometragem').default, () => ({}), /GPS/],
  ['Garagem', () => require('@/app/garagem/index').default, () => ({}), /Substituir veículo/],
  ['Veículo', () => require('@/app/garagem/[id]').default, () => ({ id: ids.vehicle }), /Corolla Hybrid/],
  ['Editar veículo', () => require('@/app/garagem/veiculo').default, () => ({ id: ids.vehicle }), /Modelo/],
  ['Substituir', () => require('@/app/garagem/substituir').default, () => ({}), /Corolla Hybrid/],
  ['Mais', () => require('@/app/mais').default, () => ({}), /Backup/],
  ['Backup', () => require('@/app/backup').default, () => ({}), /Fazer backup/],
  ['Configurações', () => require('@/app/configuracoes').default, () => ({}), /PIN/],
  ['Cadastro inicial', () => require('@/app/onboarding').default, () => ({}), /TaxiGestor|Bem-vindo|nome/i],
];
/* eslint-enable @typescript-eslint/no-require-imports */

describe("every screen renders with real data", () => {
  jest.setTimeout(20000);
  it.each(SCREENS)('%s', async (_name, load, params, expected) => {
    mockParams = params();
    const Screen = load();
    const errors: unknown[] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...a) => errors.push(a));
    await render(
      <Wrapper>
        <Screen />
      </Wrapper>,
    );
    // Let the SQLite queries resolve.
    for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 15)));
    expect(screen.queryAllByText(expected).length).toBeGreaterThan(0);
    spy.mockRestore();
    expect(errors.filter((e) => !String((e as unknown[])[0]).includes('not wrapped in act'))).toEqual([]);
  });
});

describe('seat flow on the trip screen', () => {
  jest.setTimeout(20000);
  it('opens a reserved seat and confirms boarding', async () => {
    mockParams = { id: ids.trip };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Trip = require('@/app/viagem/[id]').default;
    await render(
      <Wrapper>
        <Trip />
      </Wrapper>,
    );
    for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 15)));
    await act(async () => fireEvent.press(screen.getByLabelText(/Dianteiro passageiro: reservado/)));
    await act(async () => fireEvent.press(screen.getByText('Confirmar embarque')));
    for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 15)));
    expect((await getReservation(db, ids.reservation))!.status).toBe('embarcado');
  });
});
