/** Fuel consumption by the full-tank method. Litres are stored as integer millilitres. */

export interface FuelFill {
  odometerKm: number;
  liters: number;
  fullTank: boolean;
}

export interface ConsumptionResult {
  /** km per litre over all closed intervals, or null if there is not enough data. */
  kmPerLiter: number | null;
  /** Distance covered by the closed intervals. */
  km: number;
  liters: number;
  intervals: number;
}

/**
 * Between two consecutive full-tank fills, the fuel used equals everything poured after
 * the first one (partial fills included) up to and including the second one.
 */
export function averageConsumption(fills: FuelFill[]): ConsumptionResult {
  const sorted = [...fills].sort((a, b) => a.odometerKm - b.odometerKm);
  let km = 0;
  let liters = 0;
  let intervals = 0;
  let anchor: FuelFill | null = null;
  let pending = 0;
  for (const f of sorted) {
    if (anchor) pending += f.liters;
    if (f.fullTank) {
      if (anchor && f.odometerKm > anchor.odometerKm && pending > 0) {
        km += f.odometerKm - anchor.odometerKm;
        liters += pending;
        intervals++;
      }
      anchor = f;
      pending = 0;
    }
  }
  return { kmPerLiter: intervals > 0 ? km / liters : null, km, liters, intervals };
}

/** Estimated range on a full tank. Null unless both consumption and tank size are known. */
export function estimatedRangeKm(kmPerLiter: number | null, tankLiters: number | null): number | null {
  if (!kmPerLiter || !tankLiters) return null;
  return Math.round(kmPerLiter * tankLiters);
}

export function pricePerLiterCents(totalCents: number, liters: number): number | null {
  if (liters <= 0) return null;
  return Math.round(totalCents / liters);
}

export function costPerKmCents(costCents: number, km: number): number | null {
  if (km <= 0) return null;
  return Math.round(costCents / km);
}
