import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useColors } from '@/state/AppContext';
import { SEAT_LABEL, seatsFor, type BodyType, type SeatKey, type SeatLayout } from '@/domain/vehicles';
import { T } from '../ui';
import { space } from '@/theme/theme';

export type SeatVisual = 'livre' | 'reservado' | 'embarcado' | 'bloqueado' | 'desembarcado';

export interface SeatInfo {
  state: SeatVisual;
  /** Short name shown inside the seat. */
  label?: string;
}

const W = 220;

/** Seat rectangles for each row, computed from the layout so any car size works. */
function geometry(layout: SeatLayout) {
  const keys = seatsFor(layout);
  const rows: SeatKey[][] = [['fd'], keys.filter((k) => k.startsWith('t')), keys.filter((k) => k.startsWith('u'))].filter((r) => r.length > 0) as SeatKey[][];
  const rowTop = (i: number) => 166 + i * 106;
  const height = rowTop(rows.length - 1) + 70 + 80;
  const rects: Record<string, { x: number; y: number; w: number; h: number }> = {};
  rects.driver = { x: 46, y: 166, w: 58, h: 68 };
  rows.forEach((row, i) => {
    if (i === 0) {
      rects.fd = { x: 116, y: 166, w: 58, h: 68 };
      return;
    }
    const n = row.length;
    const inner = 140;
    const gap = 4;
    const w = (inner - gap * (n - 1)) / n;
    // Rows with two seats leave the centre free, like a real two-seat rear bench.
    const xs = n === 2 ? [40, W - 40 - w] : row.map((_, j) => 40 + j * (w + gap));
    row.forEach((k, j) => (rects[k] = { x: xs[j], y: rowTop(i), w, h: 70 }));
  });
  return { rects, height };
}

const BODY_WIDTH: Record<BodyType, number> = { sedan: 180, hatch: 176, suv: 188, minivan: 192, outro: 180 };

/**
 * Interior seen from above, front at the top. Each passenger seat is a button.
 * Colour, text and accessibility label all describe the state, so colour is never the only cue.
 */
export function SeatMap({
  layout,
  bodyType,
  color,
  seats,
  onSeatPress,
}: {
  layout: SeatLayout;
  bodyType: BodyType;
  color: string;
  seats: Partial<Record<SeatKey, SeatInfo>>;
  onSeatPress?: (k: SeatKey) => void;
}) {
  const c = useColors();
  const { rects, height } = geometry(layout);
  const bw = BODY_WIDTH[bodyType] ?? 180;
  const bx = (W - bw) / 2;
  const fills: Record<SeatVisual, string> = { livre: c.seatFree, reservado: c.green, embarcado: c.blue, bloqueado: c.orange, desembarcado: c.surface2 };

  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${height}`} accessibilityLabel="Interior do carro visto de cima, frente para cima">
      <Rect x={bx - 12} y={78} width={14} height={22} rx={5} fill={color} stroke="#000" strokeOpacity={0.25} />
      <Rect x={bx + bw - 2} y={78} width={14} height={22} rx={5} fill={color} stroke="#000" strokeOpacity={0.25} />
      <Rect x={bx} y={8} width={bw} height={height - 16} rx={bodyType === 'minivan' ? 46 : 62} fill={color} stroke="#000" strokeOpacity={0.3} strokeWidth={2} />
      <Path d={`M${bx + 24},100 Q${W / 2},78 ${bx + bw - 24},100 L${bx + bw - 32},124 Q${W / 2},110 ${bx + 32},124 Z`} fill={c.glass} />
      <Rect x={bx + 14} y={126} width={bw - 28} height={height - 126 - 44} rx={18} fill={c.surface} opacity={0.92} />
      <Path d={`M${bx + 36},${height - 38} Q${W / 2},${height - 24} ${bx + bw - 36},${height - 38} L${bx + bw - 30},${height - 52} Q${W / 2},${height - 42} ${bx + 30},${height - 52} Z`} fill={c.glass} />
      <Circle cx={76} cy={148} r={13} fill="none" stroke={c.ink} strokeWidth={3} opacity={0.7} />
      <G accessibilityLabel="Banco do motorista">
        <Rect x={rects.driver.x} y={rects.driver.y} width={rects.driver.w} height={rects.driver.h} rx={10} fill={c.graphite} />
        <SvgText x={rects.driver.x + rects.driver.w / 2} y={rects.driver.y + 38} textAnchor="middle" fontSize={11} fontWeight="700" fill={c.onGraphite}>
          Você
        </SvgText>
      </G>
      {seatsFor(layout).map((k) => {
        const r = rects[k];
        const info = seats[k] ?? { state: 'livre' as const };
        const light = info.state === 'livre' || info.state === 'desembarcado';
        const text = info.label ?? (info.state === 'livre' ? 'Livre' : info.state === 'bloqueado' ? 'Bloq.' : '');
        return (
          <G
            key={k}
            onPress={onSeatPress ? () => onSeatPress(k) : undefined}
            accessible
            accessibilityRole="button"
            accessibilityLabel={`${SEAT_LABEL[k]}: ${info.state}${info.label ? `, ${info.label}` : ''}`}>
            <Rect
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.h}
              rx={10}
              fill={fills[info.state]}
              stroke={c.ink}
              strokeOpacity={0.25}
              strokeWidth={1.5}
              strokeDasharray={info.state === 'desembarcado' ? '4 3' : undefined}
            />
            <Rect x={r.x + 4} y={r.y + r.h - 14} width={r.w - 8} height={10} rx={4} fill="#000" opacity={0.18} />
            <SvgText
              x={r.x + r.w / 2}
              y={r.y + r.h / 2 + 2}
              textAnchor="middle"
              fontSize={r.w < 50 ? 10 : 12}
              fontWeight="700"
              fill={light ? c.ink : '#FFFFFF'}>
              {text.length > 9 ? `${text.slice(0, 8)}…` : text}
            </SvgText>
          </G>
        );
      })}
      <SvgText x={W / 2} y={30} textAnchor="middle" fontSize={10} fontWeight="700" fill="#000" opacity={0.45}>
        FRENTE
      </SvgText>
    </Svg>
  );
}

export function SeatLegend() {
  const c = useColors();
  const items: [string, string, boolean?][] = [
    ['Livre', c.seatFree],
    ['Reservado', c.green],
    ['Embarcado', c.blue],
    ['Bloqueado', c.orange],
    ['Desembarcou', c.surface2, true],
    ['Motorista', c.graphite],
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map(([label, fill, dashed]) => (
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, width: '46%' }}>
          <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: fill, borderWidth: dashed ? 1.5 : 0, borderStyle: 'dashed', borderColor: c.ink2 }} />
          <T v="small">{label}</T>
        </View>
      ))}
    </View>
  );
}

/** Height-to-width ratio of the seat map for a layout, for sizing its container. */
export function seatMapAspect(layout: SeatLayout): number {
  return W / geometry(layout).height;
}
