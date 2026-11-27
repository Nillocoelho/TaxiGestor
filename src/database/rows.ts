/** Row helpers: SQLite returns snake_case columns; the app uses camelCase objects. */

type Row = Record<string, unknown>;

export function camelize<T>(row: Row, booleans: string[] = []): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    const key = k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
    out[key] = booleans.includes(key) ? v === 1 || v === true : v;
  }
  return out as T;
}

export function camelizeAll<T>(rows: Row[], booleans: string[] = []): T[] {
  return rows.map((r) => camelize<T>(r, booleans));
}

export const bool = (b: boolean | undefined | null) => (b ? 1 : 0);

/** Empty strings become NULL so optional fields stay clean. */
export const opt = (s: string | null | undefined) => {
  const t = s?.trim();
  return t ? t : null;
};
