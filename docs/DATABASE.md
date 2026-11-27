# Banco de dados

SQLite local (`taxigestor.db`) com `PRAGMA foreign_keys = ON` e `journal_mode = WAL`. O esquema completo está em `src/database/migrations.ts`, e as versões aplicadas ficam registradas em `schema_migrations` (espelhadas em `PRAGMA user_version`).

## Convenções

- IDs são UUID em texto, gerados no app.
- Dinheiro em centavos (`*_cents INTEGER`).
- Datas `YYYY-MM-DD`, horários `HH:MM`, carimbos de tempo ISO-8601.
- Nada com histórico é apagado: o registro é cancelado, arquivado ou estornado.

## Garantias feitas pelo próprio banco

| Regra | Como |
| --- | --- |
| Apenas um veículo ativo | `UNIQUE INDEX ux_vehicles_one_active ON vehicles(status) WHERE status='ativo'` |
| Apenas uma viagem em andamento | `ux_trips_one_running` |
| Um passageiro por banco por viagem | `ux_reservations_seat (trip_id, seat_key) WHERE status<>'cancelado'` |
| Um banco por passageiro por viagem | `ux_reservations_customer` |
| Pagamento não duplica | `payments.idempotency_key UNIQUE` |
| Receita/despesa automática não duplica | `ux_fin_source (source_type, source_id)` |
| Uma sessão de GPS aberta | `ux_gps_one_open` |
| Hodômetro e GPS da mesma viagem não somam | `ux_mileage_trip_source`, e o relatório ignora o GPS quando há hodômetro |
| Veículo com histórico não é apagado | `deleteVehicle` verifica as referências e as FKs impedem a exclusão |

## Diagrama

```mermaid
erDiagram
  vehicles ||--o{ trips : "faz"
  vehicles ||--o{ fuel_records : "abastece"
  vehicles ||--o{ maintenance_records : "recebe"
  vehicles ||--o{ mileage_records : "roda"
  vehicles ||--o{ gps_sessions : "registra"
  vehicles ||--o{ financial_transactions : "associa"
  vehicles ||--o{ vehicle_replacements : "substituido_por"
  customers ||--o{ reservations : "reserva"
  customers ||--o{ customer_addresses : "usa"
  trips ||--o{ reservations : "tem"
  trips ||--o{ trip_seats : "bloqueios"
  trips ||--o{ trip_stops : "paradas"
  trips ||--o{ deliveries : "leva"
  trips ||--o{ mileage_records : "mede"
  reservations ||--o{ payments : "pago_por"
  deliveries ||--o{ payments : "pago_por"
  payments ||--|| financial_transactions : "gera"
  fuel_records ||--|| financial_transactions : "gera"
  maintenance_records ||--o| financial_transactions : "gera"
  gps_sessions ||--o{ gps_points : "pontos"

  vehicles { text id PK text status "ativo|arquivado" text seat_layout text color_hex int initial_km int current_km }
  trips { text id PK text vehicle_id FK text date text departure_time text status text vehicle_snapshot }
  reservations { text id PK text trip_id FK text customer_id FK text seat_key int fare_cents text status }
  payments { text id PK int amount_cents text idempotency_key UK text status }
  financial_transactions { text id PK text kind text category int amount_cents text source_type text source_id text status }
```

Tabelas sem uso na interface 0.1 (já previstas): `energy_charge_records` (carros elétricos e plug-in) e `customer_addresses` (endereços extras).

## Migração

1. Adicione `{ version: N+1, name, sql }` ao fim de `MIGRATIONS`.
2. Nunca altere uma migração já publicada.
3. Crie ou ajuste um teste em `tests/database/`.
4. Backups de versões antigas continuam restauráveis: o restore recusa apenas backups de versão **mais nova** que o app.
