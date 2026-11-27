import { Pressable, View } from 'react-native';
import { Choice, Field, Stack, T } from '@/components/ui';
import { CarIllustration } from './CarSide';
import { useColors } from '@/state/AppContext';
import { parseBRDate, formatShortDate, todayISO } from '@/domain/dates';
import {
  BODY_TYPES,
  BODY_TYPE_LABEL,
  CAR_COLORS,
  FUEL_TYPES,
  FUEL_TYPE_LABEL,
  POWERTRAINS,
  POWERTRAIN_LABEL,
  SEAT_LAYOUTS,
  SEAT_LAYOUT_LABEL,
  SUGGESTED_VEHICLE,
  isValidPlate,
  type BodyType,
  type FuelType,
  type Powertrain,
  type SeatLayout,
  type VehicleDraft,
} from '@/domain/vehicles';
import type { Vehicle } from '@/types/models';
import { space } from '@/theme/theme';

/** Text-based form state; converted to a VehicleDraft only on save. */
export interface VehicleFormState {
  brand: string;
  model: string;
  version: string;
  year: string;
  colorName: string;
  colorHex: string;
  plate: string;
  nickname: string;
  bodyType: BodyType;
  powertrain: Powertrain;
  fuelType: FuelType;
  tankLiters: string;
  seatLayout: SeatLayout;
  initialKm: string;
  startedAt: string;
}

export function suggestedForm(startedAt: string = todayISO()): VehicleFormState {
  return {
    ...SUGGESTED_VEHICLE,
    version: '',
    year: '',
    colorName: '',
    colorHex: CAR_COLORS[0].hex,
    plate: '',
    nickname: '',
    tankLiters: '',
    initialKm: '',
    startedAt: formatShortDate(startedAt),
  };
}

export function formFromVehicle(v: Vehicle): VehicleFormState {
  return {
    brand: v.brand,
    model: v.model,
    version: v.version ?? '',
    year: v.year != null ? String(v.year) : '',
    colorName: v.colorName ?? '',
    colorHex: v.colorHex,
    plate: v.plate ?? '',
    nickname: v.nickname ?? '',
    bodyType: v.bodyType,
    powertrain: v.powertrain,
    fuelType: v.fuelType,
    tankLiters: v.tankLiters != null ? String(v.tankLiters).replace('.', ',') : '',
    seatLayout: v.seatLayout,
    initialKm: String(v.initialKm),
    startedAt: formatShortDate(v.startedAt),
  };
}

export function draftFromVehicle(v: Vehicle): VehicleDraft {
  return {
    brand: v.brand,
    model: v.model,
    version: v.version,
    year: v.year,
    colorName: v.colorName,
    colorHex: v.colorHex,
    plate: v.plate,
    nickname: v.nickname,
    bodyType: v.bodyType,
    powertrain: v.powertrain,
    fuelType: v.fuelType,
    tankLiters: v.tankLiters,
    seatLayout: v.seatLayout,
    initialKm: v.initialKm,
    startedAt: v.startedAt,
  };
}

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

/** Validates the form; returns either a draft or a message for the driver. */
export function formToDraft(f: VehicleFormState): { draft?: VehicleDraft; error?: string } {
  if (!f.brand.trim() || !f.model.trim()) return { error: 'Informe a marca e o modelo' };
  let year: number | null = null;
  if (f.year.trim()) {
    year = Number(f.year.trim());
    if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) return { error: 'Ano inválido' };
  }
  if (f.plate.trim() && !isValidPlate(f.plate)) return { error: 'Placa inválida. Use o formato ABC1234 ou ABC1D23' };
  let tank: number | null = null;
  if (f.tankLiters.trim()) {
    tank = num(f.tankLiters);
    if (!Number.isFinite(tank) || tank <= 0) return { error: 'Capacidade do tanque inválida' };
  }
  if (!f.initialKm.trim()) return { error: 'Informe a quilometragem do hodômetro' };
  const km = num(f.initialKm);
  if (!Number.isFinite(km) || km < 0) return { error: 'Quilometragem inválida' };
  const startedAt = parseBRDate(f.startedAt);
  if (!startedAt) return { error: 'Data de início inválida (use dd/mm/aaaa)' };
  return {
    draft: {
      brand: f.brand.trim(),
      model: f.model.trim(),
      version: f.version.trim() || null,
      year,
      colorName: f.colorName.trim() || null,
      colorHex: f.colorHex,
      plate: f.plate.trim() || null,
      nickname: f.nickname.trim() || null,
      bodyType: f.bodyType,
      powertrain: f.powertrain,
      fuelType: f.fuelType,
      tankLiters: tank,
      seatLayout: f.seatLayout,
      initialKm: Math.round(km),
      startedAt,
    },
  };
}

export function ColorSwatches({ value, onChange }: { value: string; onChange: (c: { name: string; hex: string }) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {CAR_COLORS.map((col) => {
        const on = col.hex.toLowerCase() === value.toLowerCase();
        return (
          <Pressable
            key={col.hex}
            accessibilityRole="radio"
            accessibilityLabel={col.name}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(col)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: col.hex,
              borderWidth: on ? 3 : 2,
              borderColor: on ? c.green : c.line,
            }}
          />
        );
      })}
    </View>
  );
}

export function VehicleForm({
  value,
  onChange,
  kmLabel = 'Quilometragem atual do hodômetro',
}: {
  value: VehicleFormState;
  onChange: (v: VehicleFormState) => void;
  kmLabel?: string;
}) {
  const set = <K extends keyof VehicleFormState>(k: K, v: VehicleFormState[K]) => onChange({ ...value, [k]: v });
  return (
    <Stack>
      <View style={{ alignItems: 'center' }}>
        <CarIllustration color={value.colorHex} bodyType={value.bodyType} width={280} />
      </View>
      <T v="small">Ano, cor, placa e quilometragem são informados por você — o app não inventa esses dados.</T>
      <Field label="Marca" value={value.brand} onChangeText={(s) => set('brand', s)} autoCapitalize="words" />
      <Field label="Modelo" value={value.model} onChangeText={(s) => set('model', s)} autoCapitalize="words" />
      <Field label="Versão (opcional)" value={value.version} onChangeText={(s) => set('version', s)} />
      <Field label="Ano (opcional)" value={value.year} onChangeText={(s) => set('year', s.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4} />
      <T v="small" style={{ fontWeight: '600' }}>
        Cor do carro no app
      </T>
      <ColorSwatches value={value.colorHex} onChange={(col) => onChange({ ...value, colorHex: col.hex, colorName: col.name })} />
      <Field label="Nome da cor (opcional)" value={value.colorName} onChangeText={(s) => set('colorName', s)} placeholder="Ex.: Prata Supernova" />
      <Field label="Placa (opcional)" value={value.plate} onChangeText={(s) => set('plate', s.toUpperCase())} autoCapitalize="characters" maxLength={8} />
      <Field label="Apelido (opcional)" value={value.nickname} onChangeText={(s) => set('nickname', s)} placeholder="Ex.: Corollinha" />
      <Choice label="Carroceria" options={BODY_TYPES.map((b) => ({ value: b, label: BODY_TYPE_LABEL[b] }))} value={value.bodyType} onChange={(v) => set('bodyType', v)} />
      <Choice label="Motorização" options={POWERTRAINS.map((p) => ({ value: p, label: POWERTRAIN_LABEL[p] }))} value={value.powertrain} onChange={(v) => set('powertrain', v)} />
      <Choice label="Combustível" options={FUEL_TYPES.map((p) => ({ value: p, label: FUEL_TYPE_LABEL[p] }))} value={value.fuelType} onChange={(v) => set('fuelType', v)} />
      <Field label="Capacidade do tanque em litros (opcional)" value={value.tankLiters} onChangeText={(s) => set('tankLiters', s)} keyboardType="decimal-pad" />
      <Choice
        label="Lugares"
        options={(Object.keys(SEAT_LAYOUTS) as SeatLayout[]).map((l) => ({ value: l, label: SEAT_LAYOUT_LABEL[l] }))}
        value={value.seatLayout}
        onChange={(v) => set('seatLayout', v)}
      />
      <Field label={kmLabel} value={value.initialKm} onChangeText={(s) => set('initialKm', s.replace(/[^\d.]/g, ''))} keyboardType="number-pad" />
      <Field label="Começou a usar em" value={value.startedAt} onChangeText={(s) => set('startedAt', s)} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
    </Stack>
  );
}
