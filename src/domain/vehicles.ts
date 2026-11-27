/** Vehicle and seat-layout rules. Nothing here is specific to a car model. */

export const BODY_TYPES = ['sedan', 'hatch', 'suv', 'minivan', 'outro'] as const;
export type BodyType = (typeof BODY_TYPES)[number];
export const BODY_TYPE_LABEL: Record<BodyType, string> = {
  sedan: 'Sedan',
  hatch: 'Hatch',
  suv: 'SUV',
  minivan: 'Minivan',
  outro: 'Outro',
};

export const POWERTRAINS = ['combustao', 'hibrido', 'hibrido_plugin', 'eletrico'] as const;
export type Powertrain = (typeof POWERTRAINS)[number];
export const POWERTRAIN_LABEL: Record<Powertrain, string> = {
  combustao: 'Combustão',
  hibrido: 'Híbrida convencional',
  hibrido_plugin: 'Híbrida plug-in',
  eletrico: 'Elétrica',
};

export const FUEL_TYPES = ['gasolina', 'etanol', 'flex', 'diesel', 'gnv', 'eletricidade'] as const;
export type FuelType = (typeof FUEL_TYPES)[number];
export const FUEL_TYPE_LABEL: Record<FuelType, string> = {
  gasolina: 'Gasolina',
  etanol: 'Etanol',
  flex: 'Flex',
  diesel: 'Diesel',
  gnv: 'GNV',
  eletricidade: 'Eletricidade',
};

/** Seat keys: f = front row, t = second row, u = third row. The driver seat is never a key. */
export type SeatKey = 'fd' | 'te' | 'tc' | 'td' | 'ue' | 'uc' | 'ud';

export const SEAT_LABEL: Record<SeatKey, string> = {
  fd: 'Dianteiro passageiro',
  te: 'Traseiro esquerdo',
  tc: 'Traseiro central',
  td: 'Traseiro direito',
  ue: 'Terceira fileira esquerda',
  uc: 'Terceira fileira central',
  ud: 'Terceira fileira direita',
};

export const SEAT_LAYOUTS = {
  '5_lugares': ['fd', 'te', 'tc', 'td'],
  '4_lugares': ['fd', 'te', 'td'],
  '7_lugares': ['fd', 'te', 'tc', 'td', 'ue', 'ud'],
  '8_lugares': ['fd', 'te', 'tc', 'td', 'ue', 'uc', 'ud'],
} as const satisfies Record<string, readonly SeatKey[]>;
export type SeatLayout = keyof typeof SEAT_LAYOUTS;

export const SEAT_LAYOUT_LABEL: Record<SeatLayout, string> = {
  '4_lugares': '4 lugares (3 passageiros)',
  '5_lugares': '5 lugares (4 passageiros)',
  '7_lugares': '7 lugares (6 passageiros)',
  '8_lugares': '8 lugares (7 passageiros)',
};

export function seatsFor(layout: SeatLayout): readonly SeatKey[] {
  return SEAT_LAYOUTS[layout] ?? SEAT_LAYOUTS['5_lugares'];
}

export function defaultLayoutFor(body: BodyType): SeatLayout {
  return body === 'minivan' ? '7_lugares' : '5_lugares';
}

export interface VehicleDraft {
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
  startedAt: string;
}

/** Suggested first vehicle. Year, colour, plate and mileage are left for the driver to fill in. */
export const SUGGESTED_VEHICLE: Pick<VehicleDraft, 'brand' | 'model' | 'bodyType' | 'powertrain' | 'fuelType' | 'seatLayout'> = {
  brand: 'Toyota',
  model: 'Corolla Hybrid',
  bodyType: 'sedan',
  powertrain: 'hibrido',
  fuelType: 'flex',
  seatLayout: '5_lugares',
};

export const CAR_COLORS: { name: string; hex: string }[] = [
  { name: 'Prata', hex: '#B8BEC3' },
  { name: 'Branco', hex: '#EEF0F0' },
  { name: 'Preto', hex: '#2A2D30' },
  { name: 'Cinza', hex: '#6D7378' },
  { name: 'Vermelho', hex: '#9E2B2B' },
  { name: 'Azul', hex: '#2B4C8C' },
  { name: 'Bege', hex: '#C9B79A' },
];

export function normalizePlate(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Accepts the old (ABC1234) and Mercosul (ABC1D23) formats. */
export function isValidPlate(plate: string): boolean {
  return /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(normalizePlate(plate));
}

export interface ReservationSeatUse {
  tripId: string;
  tripLabel: string;
  seatKey: SeatKey;
}

export interface ReplacementIssue {
  tripId: string;
  tripLabel: string;
  reason: string;
}

/**
 * Checks whether future trips can move to a vehicle with `newLayout`.
 * Active reservations and blocks must all fit in seats that exist in the new layout.
 */
export function checkReplacementCompatibility(
  uses: ReservationSeatUse[],
  newLayout: SeatLayout,
): ReplacementIssue[] {
  const seats = new Set<SeatKey>(seatsFor(newLayout));
  const byTrip = new Map<string, ReservationSeatUse[]>();
  for (const u of uses) byTrip.set(u.tripId, [...(byTrip.get(u.tripId) ?? []), u]);
  const issues: ReplacementIssue[] = [];
  for (const [tripId, list] of byTrip) {
    if (list.length > seats.size) {
      issues.push({ tripId, tripLabel: list[0].tripLabel, reason: `${list.length} lugares ocupados, o carro novo tem ${seats.size}` });
      continue;
    }
    const missing = list.filter((u) => !seats.has(u.seatKey));
    if (missing.length) {
      issues.push({
        tripId,
        tripLabel: list[0].tripLabel,
        reason: `Banco ${missing.map((m) => SEAT_LABEL[m.seatKey].toLowerCase()).join(', ')} não existe no carro novo`,
      });
    }
  }
  return issues;
}
