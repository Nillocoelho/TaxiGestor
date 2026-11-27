/** Dates are stored as local "YYYY-MM-DD" strings and times as "HH:MM". */

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function isValidISODate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return toISODate(parseISODate(iso)) === iso;
}

export function isValidTime(t: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(t);
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60;
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(min: number): string {
  return `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
}

export function nowTime(now: Date = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** Accepts "27/11/2026", "27/11" (current year) or ISO; returns ISO or null. */
export function parseBRDate(input: string, today: string = todayISO()): string | null {
  const s = input.trim();
  if (isValidISODate(s)) return s;
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(s);
  if (!m) return null;
  let year = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (year < 100) year += 2000;
  const iso = `${year}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  return isValidISODate(iso) ? iso : null;
}

/** Accepts "7", "7:30", "07h30", "730"; returns "HH:MM" or null. */
export function parseTimeInput(input: string): string | null {
  const s = input.trim().toLowerCase().replace('h', ':');
  let m = /^(\d{1,2})(?::(\d{1,2}))?:?$/.exec(s);
  if (!m) m = /^(\d{1,2})(\d{2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function weekdayName(iso: string): string {
  return WEEKDAYS[parseISODate(iso).getDay()];
}
export function weekdayShort(iso: string): string {
  return WEEKDAYS_SHORT[parseISODate(iso).getDay()];
}
export function monthName(month1: number): string {
  return MONTHS[month1 - 1];
}

/** "sexta, 27 de novembro" */
export function formatLongDate(iso: string): string {
  const d = parseISODate(iso);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
}

/** "27/11/2026" */
export function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** "Hoje", "Amanhã", "Ontem" or "sáb, 28/11". */
export function relativeDayLabel(iso: string, today: string = todayISO()): string {
  if (iso === today) return 'Hoje';
  if (iso === addDays(today, 1)) return 'Amanhã';
  if (iso === addDays(today, -1)) return 'Ontem';
  const [, m, d] = iso.split('-');
  return `${WEEKDAYS_SHORT[parseISODate(iso).getDay()]}, ${d}/${m}`;
}

export type Period = 'dia' | 'semana' | 'mes' | 'ano';

/** Inclusive [start, end] ISO range for a period containing `ref`. Weeks start on Monday. */
export function periodRange(period: Period, ref: string = todayISO()): { start: string; end: string } {
  const d = parseISODate(ref);
  switch (period) {
    case 'dia':
      return { start: ref, end: ref };
    case 'semana': {
      const offset = (d.getDay() + 6) % 7;
      const start = addDays(ref, -offset);
      return { start, end: addDays(start, 6) };
    }
    case 'mes': {
      const start = toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
      const end = toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      return { start, end };
    }
    case 'ano':
      return { start: `${d.getFullYear()}-01-01`, end: `${d.getFullYear()}-12-31` };
  }
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

/** Combines a local date and time into a Date. */
export function toDateTime(iso: string, time: string): Date {
  const d = parseISODate(iso);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}
