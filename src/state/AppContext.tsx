import { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { Db } from '@/database/db';
import { DomainError } from '@/database/db';
import { DEFAULT_PREFERENCES, getPreferences, savePreferences, type AppPreferences } from '@/database/repositories/settings';
import { palette, type Colors } from '@/theme/theme';

interface AppState {
  db: Db;
  /** Bumped after every write so screens re-query. */
  version: number;
  invalidate: () => void;
  prefs: AppPreferences;
  setPrefs: (p: Partial<AppPreferences>) => Promise<void>;
  colors: Colors;
  dark: boolean;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ db, children }: { db: Db; children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const [prefs, setPrefsState] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const system = useColorScheme();

  useEffect(() => {
    getPreferences(db).then(setPrefsState);
  }, [db]);

  const invalidate = useCallback(() => setVersion((v) => v + 1), []);
  const setPrefs = useCallback(
    async (p: Partial<AppPreferences>) => {
      setPrefsState(await savePreferences(db, p));
    },
    [db],
  );

  const dark = prefs.theme === 'escuro' || (prefs.theme === 'sistema' && system === 'dark');
  const value = useMemo(
    () => ({ db, version, invalidate, prefs, setPrefs, colors: dark ? palette.dark : palette.light, dark }),
    [db, version, invalidate, prefs, setPrefs, dark],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fora do AppProvider');
  return v;
}

export const useColors = () => useApp().colors;
export const useDb = () => useApp().db;

/**
 * Loads data and reloads it whenever anything is written (`invalidate`).
 * `deps` are extra values that should also trigger a reload (route params, filters).
 */
export function useQuery<T>(fn: (db: Db) => Promise<T>, deps: unknown[] = []): { data: T | undefined; loading: boolean; error: string | null; reload: () => void } {
  const { db, version } = useApp();
  const [tick, setTick] = useState(0);
  // Identifies the request; the previous data stays on screen while a new request runs.
  const key = JSON.stringify([version, tick, ...deps]);
  const [state, setState] = useState<{ key: string | null; data: T | undefined; error: string | null }>({ key: null, data: undefined, error: null });
  const load = useEffectEvent((d: Db) => fn(d));

  useEffect(() => {
    let alive = true;
    load(db).then(
      (data) => alive && setState({ key, data, error: null }),
      (e: unknown) => alive && setState((s) => ({ key, data: s.data, error: errorMessage(e) })),
    );
    return () => {
      alive = false;
    };
  }, [db, key]);

  return { data: state.data, loading: state.key !== key, error: state.error, reload: () => setTick((t) => t + 1) };
}

export function errorMessage(e: unknown): string {
  if (e instanceof DomainError) return e.message;
  if (e instanceof Error && /UNIQUE constraint failed: reservations/.test(e.message)) return 'Este banco ou passageiro já está reservado nesta viagem';
  if (e instanceof Error && /UNIQUE constraint failed: trips/.test(e.message)) return 'Já existe uma viagem em andamento';
  if (e instanceof Error && e.message && !/SQLITE|constraint|sqlite/i.test(e.message)) return e.message;
  return 'Não foi possível salvar. Tente de novo.';
}
