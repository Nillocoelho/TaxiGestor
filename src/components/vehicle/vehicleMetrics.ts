import type { Db } from '@/database/db';
import { vehicleStats, type VehicleStats } from '@/database/repositories/vehicles';
import { vehicleConsumption } from '@/database/repositories/vehicleCare';
import { formatBRL } from '@/domain/money';
import type { Vehicle } from '@/types/models';

export interface VehicleMetrics {
  stats: VehicleStats;
  kmPerLiter: number | null;
  costPerKmCents: number | null;
  revenuePerKmCents: number | null;
  monthlyExpenseCents: number;
  monthlyRevenueCents: number;
}

/** Normalised indicators so cars used for different periods can be compared fairly. */
export async function loadVehicleMetrics(db: Db, v: Vehicle): Promise<VehicleMetrics> {
  const [stats, cons] = await Promise.all([vehicleStats(db, v), vehicleConsumption(db, v.id)]);
  const expenses = stats.fuelCents + stats.maintenanceCents + stats.otherExpensesCents;
  return {
    stats,
    kmPerLiter: cons.kmPerLiter,
    costPerKmCents: stats.kmDriven > 0 ? Math.round(expenses / stats.kmDriven) : null,
    revenuePerKmCents: stats.kmDriven > 0 ? Math.round(stats.revenueCents / stats.kmDriven) : null,
    monthlyExpenseCents: Math.round(expenses / stats.months),
    monthlyRevenueCents: Math.round(stats.revenueCents / stats.months),
  };
}

export const fmtKmL = (v: number | null) => (v == null ? '—' : `${v.toFixed(1).replace('.', ',')} km/L`);
export const fmtMoneyOrDash = (v: number | null) => (v == null ? '—' : formatBRL(v));
