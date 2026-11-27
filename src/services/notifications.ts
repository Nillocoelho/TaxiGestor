import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Db } from '@/database/db';
import { getPreferences } from '@/database/repositories/settings';
import { listTrips } from '@/database/repositories/trips';
import { listDeliveries, OPEN_DELIVERY_STATUSES } from '@/database/repositories/deliveries';
import { getActiveVehicle } from '@/database/repositories/vehicles';
import { upcomingMaintenance } from '@/database/repositories/vehicleCare';
import { addDays, toDateTime, todayISO } from '@/domain/dates';
import { newId, nowISO } from '@/domain/ids';
import { MAINTENANCE_CATEGORY_LABEL, type MaintenanceCategory } from '@/types/models';

/**
 * Local notifications only (no push server). Instead of tracking every edit, the app
 * re-plans all reminders after any change: cancel what was scheduled, schedule again.
 */
const CHANNEL = 'lembretes';

export function configureNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Lembretes do TaxiGestor',
      // Re-exported through a wildcard the import plugin cannot follow; tsc checks it.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function schedule(db: Db, kind: string, refId: string, when: Date, title: string, body: string) {
  if (when.getTime() <= Date.now() + 30_000) return;
  const id = await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { kind, refId } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
  });
  await db.run(
    `INSERT INTO reminders (id, kind, ref_id, notification_id, fire_at, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(kind, ref_id) DO UPDATE SET notification_id = excluded.notification_id, fire_at = excluded.fire_at`,
    [newId(), kind, refId, id, when.toISOString(), nowISO()],
  );
}

/** Rebuilds every scheduled reminder from the current data. Safe to call often. */
export async function rescheduleAll(db: Db): Promise<void> {
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await db.run('DELETE FROM reminders');
  const prefs = await getPreferences(db);
  const today = todayISO();
  const horizon = addDays(today, 14);

  if (prefs.notifyTrips) {
    for (const t of await listTrips(db, { from: today, to: horizon, status: ['agendada'] })) {
      const pax = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM reservations WHERE trip_id = ? AND status <> 'cancelado'", [t.id]);
      const when = new Date(toDateTime(t.date, t.departureTime).getTime() - prefs.tripReminderMinutes * 60_000);
      await schedule(db, 'viagem', t.id, when, `Viagem às ${t.departureTime}`, `${t.origin} → ${t.destination} · ${pax?.n ?? 0} passageiro(s)`);
    }
  }
  if (prefs.notifyDeliveries) {
    for (const d of await listDeliveries(db, { status: OPEN_DELIVERY_STATUSES, from: today, to: horizon })) {
      const when = d.time ? new Date(toDateTime(d.date, d.time).getTime() - 30 * 60_000) : toDateTime(d.date, '08:00');
      await schedule(db, 'frete', d.id, when, 'Frete pendente', `${d.description} → ${d.dropoffAddress}`);
    }
  }
  if (prefs.notifyMaintenance) {
    const v = await getActiveVehicle(db);
    if (v) {
      for (const u of await upcomingMaintenance(db, v.id, v.currentKm, today)) {
        if (!u.record.nextDate) continue;
        const when = toDateTime(addDays(u.record.nextDate, -3), '09:00');
        const name = MAINTENANCE_CATEGORY_LABEL[u.record.category as MaintenanceCategory] ?? 'Manutenção';
        await schedule(db, 'manutencao', u.record.id, when, `${name} em 3 dias`, `Programada para ${u.record.nextDate.split('-').reverse().join('/')}`);
      }
    }
  }
  if (prefs.notifyBackupDays > 0) {
    const last = await db.get<{ d: string | null }>("SELECT MAX(created_at) AS d FROM backup_history WHERE kind = 'exportado'");
    const base = last?.d ? new Date(last.d) : new Date();
    const when = new Date(base.getTime() + prefs.notifyBackupDays * 86_400_000);
    when.setHours(19, 0, 0, 0);
    if (when.getTime() < Date.now()) when.setTime(Date.now() + 2 * 3_600_000);
    await schedule(db, 'backup', 'backup', when, 'Hora de fazer backup', 'Guarde uma cópia dos seus dados fora do celular.');
  }
}
