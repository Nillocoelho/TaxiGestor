import type { Db } from './db';

/**
 * Versioned migrations. Never edit a migration that already shipped; add a new one.
 * The applied version is tracked in schema_migrations (and mirrored in PRAGMA user_version).
 */
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'esquema_inicial',
    sql: `
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE driver_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  photo_uri TEXT,
  onboarding_done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  version TEXT,
  year INTEGER,
  color_name TEXT,
  color_hex TEXT NOT NULL DEFAULT '#B8BEC3',
  plate TEXT,
  nickname TEXT,
  body_type TEXT NOT NULL CHECK (body_type IN ('sedan','hatch','suv','minivan','outro')),
  powertrain TEXT NOT NULL CHECK (powertrain IN ('combustao','hibrido','hibrido_plugin','eletrico')),
  fuel_type TEXT NOT NULL,
  tank_liters REAL,
  seat_layout TEXT NOT NULL,
  initial_km INTEGER NOT NULL DEFAULT 0,
  current_km INTEGER NOT NULL DEFAULT 0,
  final_km INTEGER,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('ativo','arquivado')),
  photo_uri TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Only one active vehicle at a time.
CREATE UNIQUE INDEX ux_vehicles_one_active ON vehicles(status) WHERE status = 'ativo';

CREATE TABLE vehicle_replacements (
  id TEXT PRIMARY KEY,
  old_vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  new_vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  replaced_at TEXT NOT NULL,
  final_km INTEGER NOT NULL,
  moved_trips INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  nickname TEXT,
  phone TEXT,
  address TEXT,
  lat REAL,
  lng REAL,
  notes TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX ix_customers_name ON customers(name);

CREATE TABLE customer_addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT,
  address TEXT NOT NULL,
  lat REAL,
  lng REAL,
  created_at TEXT NOT NULL
);

CREATE TABLE trips (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  departure_time TEXT NOT NULL,
  arrival_time TEXT,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('agendada','em_andamento','concluida','cancelada')),
  -- Snapshot keeps the historic look of the trip even after the vehicle changes.
  vehicle_snapshot TEXT NOT NULL,
  seat_layout TEXT NOT NULL,
  start_km INTEGER,
  end_km INTEGER,
  started_at TEXT,
  finished_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX ix_trips_date ON trips(date, departure_time);
CREATE INDEX ix_trips_vehicle ON trips(vehicle_id);
-- Only one trip in progress at a time.
CREATE UNIQUE INDEX ux_trips_one_running ON trips(status) WHERE status = 'em_andamento';

CREATE TABLE trip_seats (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  seat_key TEXT NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0,
  block_reason TEXT,
  PRIMARY KEY (trip_id, seat_key)
);

CREATE TABLE reservations (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  seat_key TEXT NOT NULL,
  pickup_address TEXT,
  dropoff_address TEXT,
  pickup_time TEXT,
  fare_cents INTEGER NOT NULL DEFAULT 0 CHECK (fare_cents >= 0),
  payment_method TEXT,
  status TEXT NOT NULL CHECK (status IN ('reservado','embarcado','desembarcado','cancelado')),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- One active reservation per seat per trip.
CREATE UNIQUE INDEX ux_reservations_seat ON reservations(trip_id, seat_key) WHERE status <> 'cancelado';
-- A customer cannot hold two active seats on the same trip.
CREATE UNIQUE INDEX ux_reservations_customer ON reservations(trip_id, customer_id) WHERE status <> 'cancelado';
CREATE INDEX ix_reservations_customer ON reservations(customer_id);

CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,
  sender_name TEXT NOT NULL,
  sender_phone TEXT,
  recipient_name TEXT,
  recipient_phone TEXT,
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  photo_uri TEXT,
  pickup_address TEXT,
  dropoff_address TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT,
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  payment_method TEXT,
  status TEXT NOT NULL CHECK (status IN ('agendado','aguardando_coleta','coletado','em_transporte','entregue','cancelado')),
  notes TEXT,
  trip_id TEXT REFERENCES trips(id),
  vehicle_id TEXT REFERENCES vehicles(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX ix_deliveries_date ON deliveries(date);

CREATE TABLE trip_stops (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('embarque','desembarque','coleta','entrega','parada','destino')),
  address TEXT NOT NULL,
  lat REAL,
  lng REAL,
  position INTEGER NOT NULL,
  planned_time TEXT,
  reservation_id TEXT REFERENCES reservations(id),
  delivery_id TEXT REFERENCES deliveries(id),
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','concluida','cancelada')),
  created_at TEXT NOT NULL
);
CREATE INDEX ix_trip_stops_trip ON trip_stops(trip_id, position);

CREATE TABLE financial_transactions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('receita','despesa')),
  category TEXT NOT NULL,
  description TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  date TEXT NOT NULL,
  payment_method TEXT,
  notes TEXT,
  trip_id TEXT REFERENCES trips(id),
  vehicle_id TEXT REFERENCES vehicles(id),
  -- Origin of automatic entries (payment, fuel, maintenance); prevents duplicates.
  source_type TEXT,
  source_id TEXT,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','estornado')),
  reversed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_fin_source ON financial_transactions(source_type, source_id) WHERE source_type IS NOT NULL;
CREATE INDEX ix_fin_date ON financial_transactions(date);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  reservation_id TEXT REFERENCES reservations(id),
  delivery_id TEXT REFERENCES deliveries(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  method TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','estornado')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  CHECK ((reservation_id IS NULL) <> (delivery_id IS NULL))
);
CREATE INDEX ix_payments_reservation ON payments(reservation_id);
CREATE INDEX ix_payments_delivery ON payments(delivery_id);

CREATE TABLE fuel_records (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  liters REAL,
  price_per_liter_cents INTEGER,
  odometer_km INTEGER,
  station TEXT,
  fuel_type TEXT,
  full_tank INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_fuel_vehicle ON fuel_records(vehicle_id, date);

CREATE TABLE energy_charge_records (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  kwh REAL NOT NULL,
  total_cents INTEGER NOT NULL,
  odometer_km INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE mileage_records (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  trip_id TEXT REFERENCES trips(id),
  date TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('hodometro','gps','manual')),
  start_km INTEGER,
  end_km INTEGER,
  distance_km REAL NOT NULL CHECK (distance_km >= 0),
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_mileage_vehicle ON mileage_records(vehicle_id, date);
-- A trip has at most one confirmed and one GPS estimate; the confirmed value wins in reports.
CREATE UNIQUE INDEX ux_mileage_trip_source ON mileage_records(trip_id, source) WHERE trip_id IS NOT NULL;

CREATE TABLE gps_sessions (
  id TEXT PRIMARY KEY,
  trip_id TEXT REFERENCES trips(id),
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('ativa','pausada','encerrada','interrompida')),
  distance_m REAL NOT NULL DEFAULT 0,
  last_lat REAL,
  last_lng REAL,
  last_accuracy REAL,
  last_ts INTEGER,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_gps_one_open ON gps_sessions(vehicle_id) WHERE status IN ('ativa','pausada');

CREATE TABLE gps_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES gps_sessions(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy REAL,
  ts INTEGER NOT NULL
);
CREATE INDEX ix_gps_points_session ON gps_points(session_id, ts);

CREATE TABLE maintenance_records (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  odometer_km INTEGER,
  category TEXT NOT NULL,
  description TEXT,
  cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  shop TEXT,
  next_date TEXT,
  next_km INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_maintenance_vehicle ON maintenance_records(vehicle_id, date);

CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  notification_id TEXT,
  fire_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_reminders_ref ON reminders(kind, ref_id);

CREATE TABLE backup_history (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('exportado','restaurado','seguranca')),
  file_name TEXT,
  schema_version INTEGER NOT NULL
);
`,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export async function migrate(db: Db): Promise<number> {
  await db.exec('PRAGMA foreign_keys = ON;');
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);`);
  const row = await db.get<{ v: number | null }>('SELECT MAX(version) AS v FROM schema_migrations');
  let current = row?.v ?? 0;
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    await db.transaction(async () => {
      await db.exec(m.sql);
      await db.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', [m.version, m.name, new Date().toISOString()]);
    });
    await db.exec(`PRAGMA user_version = ${m.version}`);
    current = m.version;
  }
  return current;
}
