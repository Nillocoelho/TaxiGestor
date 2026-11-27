import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { useColors } from '@/state/AppContext';

/** Rounds up to a "nice" chart maximum (1, 2, 2.5, 5 × 10^n) so grid labels are readable. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/**
 * Vertical bars drawn to one scale. Values are in reais (not cents) for the axis labels.
 * `highlight` marks the bar to emphasise (today).
 */
export function BarChart({ data, highlight, height = 170 }: { data: { label: string; value: number }[]; highlight?: number; height?: number }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const ticks = [0, max / 3, (2 * max) / 3, max];
  const left = 40;
  const right = 6;
  const top = 10;
  const bottom = 22;
  const plotH = height - top - bottom;
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const step = width > 0 ? (width - left - right) / Math.max(1, data.length) : 0;
  const barW = Math.max(4, Math.min(26, step * 0.6));
  const showEvery = data.length > 14 ? Math.ceil(data.length / 7) : 1;
  const fmt = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : Math.round(v).toLocaleString('pt-BR'));

  return (
    <View onLayout={onLayout} style={{ width: '100%', height }} accessibilityLabel={`Gráfico de barras: ${data.map((d) => `${d.label} R$ ${Math.round(d.value)}`).join(', ')}`}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {ticks.map((t) => (
            <Line key={`g${t}`} x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke={c.line} strokeWidth={1} />
          ))}
          {ticks.map((t) => (
            <SvgText key={`l${t}`} x={left - 6} y={y(t) + 4} fontSize={10} fill={c.ink2} textAnchor="end">
              {fmt(t)}
            </SvgText>
          ))}
          {data.map((d, i) => {
            const cx = left + step * i + step / 2;
            const h = Math.max(0, top + plotH - y(d.value));
            const on = i === highlight;
            return (
              <Rect key={`b${i}`} x={cx - barW / 2} y={y(d.value)} width={barW} height={h} rx={3} fill={c.green} opacity={on || highlight == null ? 1 : 0.55} />
            );
          })}
          {data.map((d, i) =>
            i % showEvery === 0 || i === highlight ? (
              <SvgText
                key={`x${i}`}
                x={left + step * i + step / 2}
                y={height - 6}
                fontSize={10}
                fontWeight={i === highlight ? '700' : '400'}
                fill={i === highlight ? c.ink : c.ink2}
                textAnchor="middle">
                {d.label}
              </SvgText>
            ) : null,
          )}
        </Svg>
      ) : null}
    </View>
  );
}

/** Horizontal share bar used for category breakdowns. */
export function ShareBar({ ratio, color }: { ratio: number; color: string }) {
  const c = useColors();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surface2, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, height: '100%', backgroundColor: color, borderRadius: 3 }} />
    </View>
  );
}
