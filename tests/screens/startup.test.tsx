/**
 * Startup regression tests. v0.2.0 closed on open because SQLiteProvider throws on render
 * when it gets `onError` together with `useSuspense`; screen tests did not mount it.
 * These tests use the real SQLiteProvider from expo-sqlite (only the native side is absent).
 */
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';

jest.mock('@/database/openDatabase', () => ({
  unlockConnection: jest.fn(async () => true),
  prepareDatabase: jest.fn(async () => ({ encrypted: true, migrated: false })),
  databaseStatus: () => ({ encrypted: true, migrated: false }),
  getDatabaseKey: jest.fn(async () => 'a'.repeat(64)),
}));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-location', () => ({}));
jest.mock('expo-notifications', () => ({ setNotificationHandler: jest.fn() }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: jest.fn(async () => true) }));
jest.mock('expo-router', () => ({ Stack: () => null }));
jest.mock('@/components/LockGate', () => ({ LockGate: ({ children }: { children: unknown }) => children }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'x', getRandomBytes: (n: number) => new Uint8Array(n) }));

describe('app startup', () => {
  it('the database provider renders with the real SQLiteProvider without throwing', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseProvider } = require('@/database/DatabaseProvider');
    await expect(
      render(
        <DatabaseProvider onError={() => undefined}>
          <Text>app</Text>
        </DatabaseProvider>,
      ),
    ).resolves.toBeDefined();
  });

  it('the real SQLiteProvider does reject onError + useSuspense (guards this test against false passes)', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SQLiteProvider } = require('expo-sqlite');
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(
      render(
        <SQLiteProvider databaseName="x" onError={() => undefined} useSuspense>
          <Text>app</Text>
        </SQLiteProvider>,
      ),
    ).rejects.toThrow('Cannot use `onError` with `useSuspense`');
    spy.mockRestore();
  });

  it('exports an error boundary so unexpected errors show a screen instead of closing the app', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    expect(typeof require('@/app/_layout').ErrorBoundary).toBe('function');
  });
});
