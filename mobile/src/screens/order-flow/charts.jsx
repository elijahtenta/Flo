import { Platform } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { barsModel, cumModel, frame, priceModel, timeLabels } from '@/flow/chart-math';
import { useTheme } from '@/theme';

// Three small charts on one time axis. Each takes the same columns and the index of the
// column being read (or null), and draws what chart-math.js works out.

export const BARS_H = 132;
export const LINE_H = 110;
const AXIS_H = 18;
const TICK_FONT = 10.5;
// On a phone, chart text already uses the system font. A browser needs to be told.
const TICK_FAMILY = Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", sans-serif' : undefined;

function HLine({ f, y, color }) {
  return <Line x1={f.x0} x2={f.x1} y1={y} y2={y} stroke={color} strokeWidth={1} />;
}
function YTick({ f, y, label, color }) {
  return (
    <SvgText x={f.x0 - 6} y={y + 3.7} fontSize={TICK_FONT} fontFamily={TICK_FAMILY} fill={color} textAnchor="end">
      {label}
    </SvgText>
  );
}
function Crosshair({ f, i, color }) {
  return <Line x1={f.cx(i)} x2={f.cx(i)} y1={f.y0 - 4} y2={f.y1 + 4} stroke={color} strokeWidth={1} />;
}
// A marker with a ring in the card colour, so it stays readable where it crosses a line.
function Dot({ x, y, color, ring }) {
  return <Circle cx={x} cy={y} r={4} fill={color} stroke={ring} strokeWidth={2} />;
}

// Net flow per column: up from zero for net buying, down for net selling.
export function BarsChart({ cols, sel, width }) {
  const t = useTheme();
  const f = frame(width, BARS_H, cols.length);
  const m = barsModel(cols, f);
  return (
    <Svg width={width} height={BARS_H}>
      <HLine f={f} y={f.y0} color={t.grid} />
      <HLine f={f} y={f.y1} color={t.grid} />
      {sel != null ? (
        <Rect x={f.cx(sel) - f.slot / 2} y={f.y0 - 4} width={f.slot} height={f.y1 - f.y0 + 8} fill={t.wash} />
      ) : null}
      <HLine f={f} y={m.zeroY} color={t.axis} />
      {m.ticks.map((tick) => (
        <YTick key={tick.label} f={f} y={tick.y} label={tick.label} color={t.text2} />
      ))}
      {m.bars.map((bar) => (
        // The column still filling is drawn lighter.
        <Path key={bar.i} d={bar.d} fill={bar.side === 'buy' ? t.buy : t.sell} opacity={bar.filling ? 0.55 : 1} />
      ))}
    </Svg>
  );
}

// Running total of net flow since the left edge: one line, in the buy colour above zero and
// the sell colour below it.
export function CumChart({ cols, sel, width }) {
  const t = useTheme();
  const f = frame(width, LINE_H, cols.length);
  const m = cumModel(cols, f);
  const last = cols.length - 1;
  const colorAt = (i) => (cols[i].cum >= 0 ? t.buy : t.sell);
  return (
    <Svg width={width} height={LINE_H}>
      <Defs>
        <ClipPath id="cumUp">
          <Rect x={0} y={f.y0 - 6} width={width} height={m.zeroY - f.y0 + 6} />
        </ClipPath>
        <ClipPath id="cumDown">
          <Rect x={0} y={m.zeroY} width={width} height={f.y1 + 6 - m.zeroY} />
        </ClipPath>
      </Defs>
      {m.ticks.map((tick) => (
        <G key={tick.label}>
          <HLine f={f} y={tick.y} color={tick.zero ? t.axis : t.grid} />
          <YTick f={f} y={tick.y} label={tick.label} color={t.text2} />
        </G>
      ))}
      {m.hasData ? (
        <>
          <G clipPath="url(#cumUp)">
            <Path d={m.area} fill={t.buy} fillOpacity={0.1} />
            <Path d={m.line} fill="none" stroke={t.buy} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          </G>
          <G clipPath="url(#cumDown)">
            <Path d={m.area} fill={t.sell} fillOpacity={0.1} />
            <Path d={m.line} fill="none" stroke={t.sell} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          </G>
          <Dot x={m.points[last][0]} y={m.points[last][1]} color={colorAt(last)} ring={t.surface} />
        </>
      ) : null}
      {sel != null ? <Crosshair f={f} i={sel} color={t.text2} /> : null}
      {sel != null && m.hasData ? (
        <Dot x={m.points[sel][0]} y={m.points[sel][1]} color={colorAt(sel)} ring={t.surface} />
      ) : null}
    </Svg>
  );
}

// Price, with the time axis the three charts share underneath.
export function PriceChart({ cols, sel, width, withSec }) {
  const t = useTheme();
  const f = frame(width, LINE_H, cols.length);
  const m = priceModel(cols, f);
  const end = m.points[m.points.length - 1];
  const picked = sel != null ? m.points.find((p) => p.i === sel) : null;
  const axisY = f.y1 + 6;
  return (
    <Svg width={width} height={LINE_H + AXIS_H}>
      {m.ticks.map((tick) => (
        <G key={tick.label}>
          <HLine f={f} y={tick.y} color={t.grid} />
          <YTick f={f} y={tick.y} label={tick.label} color={t.text2} />
        </G>
      ))}
      {m.hasData ? (
        <>
          <Path d={m.line} fill="none" stroke={t.price} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <Dot x={end.x} y={end.y} color={t.price} ring={t.surface} />
        </>
      ) : null}
      {sel != null ? <Crosshair f={f} i={sel} color={t.text2} /> : null}
      {picked ? <Dot x={picked.x} y={picked.y} color={t.price} ring={t.surface} /> : null}
      <HLine f={f} y={axisY} color={t.axis} />
      {timeLabels(cols, f, withSec).map((label) => (
        <SvgText
          key={label.anchor + label.x}
          x={label.x}
          y={axisY + 14}
          fontSize={TICK_FONT}
          fontFamily={TICK_FAMILY}
          fill={t.text2}
          textAnchor={label.anchor}>
          {label.text}
        </SvgText>
      ))}
    </Svg>
  );
}
