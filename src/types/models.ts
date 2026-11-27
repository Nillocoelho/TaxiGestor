import type { PaymentMethod } from '@/domain/money';
import type { BodyType, FuelType, Powertrain, SeatKey, SeatLayout } from '@/domain/vehicles';

export interface Driver {
  name: string;
  photoUri: string | null;
  onboardingDone: boolean;
}

export type VehicleStatus = 'ativo' | 'arquivado';

export interface Vehicle {
  id: string;
  brand: string;
  model: string;
  version: string | null;
  year: number | null;
  colorName: string | null;
  colorHex: string;
  plate: string | null;
  nickname: string | null;
  bodyType: BodyType;
  powertrain: Powertrain;
  fuelType: FuelType;
  tankLiters: number | null;
  seatLayout: SeatLayout;
  initialKm: number;
  currentKm: number;
  finalKm: number | null;
  startedAt: string;
  endedAt: string | null;
  status: VehicleStatus;
  photoUri: string | null;
}

/** What a trip remembers about its vehicle, even after the car is replaced. */
export interface VehicleSnapshot {
  brand: string;
  model: string;
  nickname: string | null;
  colorHex: string;
  bodyType: BodyType;
  plate: string | null;
}

export interface Customer {
  id: string;
  name: string;
  nickname: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  archived: boolean;
  createdAt: string;
}

export type TripStatus = 'agendada' | 'em_andamento' | 'concluida' | 'cancelada';
export const TRIP_STATUS_LABEL: Record<TripStatus, string> = {
  agendada: 'Agendada',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

export interface Trip {
  id: string;
  vehicleId: string;
  date: string;
  departureTime: string;
  arrivalTime: string | null;
  origin: string;
  destination: string;
  notes: string | null;
  status: TripStatus;
  vehicle: VehicleSnapshot;
  seatLayout: SeatLayout;
  startKm: number | null;
  endKm: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export type ReservationStatus = 'reservado' | 'embarcado' | 'desembarcado' | 'cancelado';
export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  reservado: 'Reservado',
  embarcado: 'Embarcado',
  desembarcado: 'Desembarcou',
  cancelado: 'Cancelado',
};

export interface Reservation {
  id: string;
  tripId: string;
  customerId: string;
  seatKey: SeatKey;
  pickupAddress: string | null;
  dropoffAddress: string | null;
  pickupTime: string | null;
  fareCents: number;
  paymentMethod: PaymentMethod | null;
  status: ReservationStatus;
  notes: string | null;
}

/** Reservation joined with customer and payment totals, for screens. */
export interface ReservationView extends Reservation {
  customerName: string;
  customerNickname: string | null;
  customerPhone: string | null;
  paidCents: number;
}

export interface TripSeatBlock {
  seatKey: SeatKey;
  reason: string | null;
}

export type DeliveryStatus = 'agendado' | 'aguardando_coleta' | 'coletado' | 'em_transporte' | 'entregue' | 'cancelado';
export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  agendado: 'Agendado',
  aguardando_coleta: 'Aguardando coleta',
  coletado: 'Coletado',
  em_transporte: 'Em transporte',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};

export interface Delivery {
  id: string;
  senderName: string;
  senderPhone: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  description: string;
  quantity: number;
  photoUri: string | null;
  pickupAddress: string | null;
  dropoffAddress: string;
  date: string;
  time: string | null;
  priceCents: number;
  paymentMethod: PaymentMethod | null;
  status: DeliveryStatus;
  notes: string | null;
  tripId: string | null;
  vehicleId: string | null;
  paidCents: number;
}

export type StopKind = 'embarque' | 'desembarque' | 'coleta' | 'entrega' | 'parada' | 'destino';
export const STOP_KIND_LABEL: Record<StopKind, string> = {
  embarque: 'Embarque',
  desembarque: 'Desembarque',
  coleta: 'Coleta',
  entrega: 'Entrega',
  parada: 'Parada',
  destino: 'Destino final',
};

export interface TripStop {
  id: string;
  tripId: string;
  kind: StopKind;
  address: string;
  lat: number | null;
  lng: number | null;
  position: number;
  plannedTime: string | null;
  reservationId: string | null;
  deliveryId: string | null;
  status: 'pendente' | 'concluida' | 'cancelada';
}

export interface FinancialTransaction {
  id: string;
  kind: 'receita' | 'despesa';
  category: string;
  description: string | null;
  amountCents: number;
  date: string;
  paymentMethod: PaymentMethod | null;
  notes: string | null;
  tripId: string | null;
  vehicleId: string | null;
  sourceType: string | null;
  sourceId: string | null;
  status: 'ativo' | 'estornado';
}

export interface FuelRecord {
  id: string;
  vehicleId: string;
  date: string;
  totalCents: number;
  liters: number | null;
  pricePerLiterCents: number | null;
  odometerKm: number | null;
  station: string | null;
  fuelType: string | null;
  fullTank: boolean;
  notes: string | null;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  date: string;
  odometerKm: number | null;
  category: string;
  description: string | null;
  costCents: number;
  shop: string | null;
  nextDate: string | null;
  nextKm: number | null;
  notes: string | null;
}

export const MAINTENANCE_CATEGORIES = [
  'troca_oleo',
  'filtros',
  'pneus',
  'alinhamento',
  'balanceamento',
  'freios',
  'revisao',
  'bateria',
  'sistema_hibrido',
  'reparo',
  'outra',
] as const;
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];
export const MAINTENANCE_CATEGORY_LABEL: Record<MaintenanceCategory, string> = {
  troca_oleo: 'Troca de óleo',
  filtros: 'Filtros',
  pneus: 'Pneus',
  alinhamento: 'Alinhamento',
  balanceamento: 'Balanceamento',
  freios: 'Freios',
  revisao: 'Revisão',
  bateria: 'Bateria',
  sistema_hibrido: 'Sistema híbrido',
  reparo: 'Reparo',
  outra: 'Outra manutenção',
};

export interface MileageRecord {
  id: string;
  vehicleId: string;
  tripId: string | null;
  date: string;
  source: 'hodometro' | 'gps' | 'manual';
  startKm: number | null;
  endKm: number | null;
  distanceKm: number;
  notes: string | null;
}

export interface GpsSession {
  id: string;
  tripId: string | null;
  vehicleId: string;
  startedAt: string;
  endedAt: string | null;
  status: 'ativa' | 'pausada' | 'encerrada' | 'interrompida';
  distanceM: number;
  lastLat: number | null;
  lastLng: number | null;
  lastAccuracy: number | null;
  lastTs: number | null;
}
