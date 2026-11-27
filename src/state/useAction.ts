import { useCallback, useRef, useState } from 'react';
import type { Db } from '@/database/db';
import { rescheduleAll } from '@/services/notifications';
import { errorMessage, useApp } from './AppContext';
import { useToast } from './Toast';

let rescheduleTimer: ReturnType<typeof setTimeout> | null = null;

/** Re-plans reminders shortly after changes, batching bursts of edits. */
export function scheduleReminderRefresh(db: Db) {
  if (rescheduleTimer) clearTimeout(rescheduleTimer);
  rescheduleTimer = setTimeout(() => {
    rescheduleAll(db).catch(() => undefined);
  }, 1500);
  // Never keep a test runner (Node) alive just for this timer.
  (rescheduleTimer as unknown as { unref?: () => void }).unref?.();
}

/**
 * Runs a write, refreshes every screen and the reminders, and reports the result.
 * Returns undefined when the action failed (the error is kept in `error` for the screen).
 */
export function useAction() {
  const { db, invalidate } = useApp();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  const run = useCallback(
    async <T>(fn: (db: Db) => Promise<T>, success?: string): Promise<T | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setError(null);
      try {
        const out = await fn(db);
        invalidate();
        scheduleReminderRefresh(db);
        if (success) toast(success);
        return out;
      } catch (e) {
        setError(errorMessage(e));
        return undefined;
      } finally {
        running.current = false;
      }
    },
    [db, invalidate, toast],
  );

  return { run, error, setError };
}
