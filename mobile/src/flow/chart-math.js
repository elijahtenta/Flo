// Geometry for the three charts: where every tick, bar and line point goes.
// Pure arithmetic, so the chart components only have to draw what comes out.

import { clock, fmtAxis, niceCeil } from '../utils/format.js';

const PAD = { left: 50, right: 12, top: 8, bottom: 8 };
const f1 = (n) => n.toFixed(1);

// The plot area inside a chart of the given width, split into n equal columns.
export function frame(width, plotH, n = 30) {
  const x0 = PAD.left, x1 = width - PAD.right, slot = (x1 - x0) / n;
  return { width, plotH, n, x0, x1, y0: PAD.top, y1: plotH - PAD.bottom, slot, cx: (i) => x0 + slot * (i + 0.5) };
}

// Which column an x position (a touch) falls in.
export function columnAt(x, f) {
  return Math.max(0, Math.min(f.n - 1, Math.floor((x - f.x0) / f.slot)));
}

export const linePath = (points) => 'M' + points.map((p) => f1(p[0]) + ',' + f1(p[1])).join('L');

// A bar from baseY to tipY with the tip's two corners rounded and the base square.
function barPath(x, w, baseY, tipY, r) {
  const k = tipY < baseY ? r : -r;
  return 'M' + f1(x) + ',' + f1(baseY) + 'V' + f1(tipY + k) +
    'Q' + f1(x) + ',' + f1(tipY) + ' ' + f1(x + r) + ',' + f1(tipY) + 'H' + f1(x + w - r) +
    'Q' + f1(x + w) + ',' + f1(tipY) + ' ' + f1(x + w) + ',' + f1(tipY + k) + 'V' + f1(baseY) + 'Z';
}

// Net flow per column: a bar up from zero for net buying, down for net selling.
export function barsModel(cols, f) {
  const max = niceCeil(cols.reduce((m, c) => Math.max(m, Math.abs(c.net)), 0)) || 1;
  const zeroY = (f.y0 + f.y1) / 2, half = (f.y1 - f.y0) / 2;
  const w = Math.max(2, Math.min(24, f.slot - 2));
  const bars = [];
  cols.forEach((c, i) => {
    if (!c.net) return;
    const up = c.net > 0;
    const h = Math.max(1.5, (Math.abs(c.net) / max) * half);
    const tipY = up ? zeroY - h : zeroY + h;
    const x = f.cx(i) - w / 2;
    bars.push({
      i, side: up ? 'buy' : 'sell', x, w, baseY: zeroY, tipY,
      filling: i === cols.length - 1, // the last column is still collecting trades
      d: barPath(x, w, zeroY, tipY, Math.min(4, w / 2, h)),
    });
  });
  return {
    max, zeroY, bars,
    ticks: [{ y: f.y0, label: fmtAxis(max) }, { y: zeroY, label: '0' }, { y: f.y1, label: fmtAxis(-max) }],
  };
}

// Running total of net flow since the left edge. The scale always includes zero.
export function cumModel(cols, f) {
  let lo = 0, hi = 0, hasData = false;
  for (const c of cols) {
    if (c.cum < lo) lo = c.cum;
    if (c.cum > hi) hi = c.cum;
    if (c.buy || c.sell) hasData = true;
  }
  if (hi === lo) { lo = -1; hi = 1; }
  const step = niceCeil((hi - lo) / 3);
  lo = Math.floor(lo / step + 1e-9) * step;
  hi = Math.ceil(hi / step - 1e-9) * step;
  const y = (v) => f.y1 - ((v - lo) / (hi - lo)) * (f.y1 - f.y0);
  const ticks = [];
  const n = Math.round((hi - lo) / step);
  for (let k = 0; k <= n; k++) {
    const v = lo + k * step, zero = Math.abs(v) < step / 1e6;
    ticks.push({ y: y(v), label: zero ? '0' : fmtAxis(v), zero });
  }
  const points = cols.map((c, i) => [f.cx(i), y(c.cum)]);
  const zeroY = y(0), last = points.length - 1;
  const line = linePath(points);
  return {
    hasData, ticks, zeroY, points, line,
    area: line + 'L' + f1(points[last][0]) + ',' + f1(zeroY) + 'L' + f1(points[0][0]) + ',' + f1(zeroY) + 'Z',
  };
}

// Price per column. Columns before the first trade have no point.
export function priceModel(cols, f) {
  let lo = Infinity, hi = -Infinity;
  for (const c of cols) {
    if (c.price == null) continue;
    if (c.price < lo) lo = c.price;
    if (c.price > hi) hi = c.price;
  }
  if (lo === Infinity) return { hasData: false, ticks: [], points: [], line: '' };
  // A flat price still gets a scale: one percent either side, so a coin worth cents is not
  // drawn on a scale of whole dollars.
  if (hi === lo) { const room = Math.abs(hi) * 0.01 || 1; lo -= room; hi += room; }
  const pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  const y = (v) => f.y1 - ((v - lo) / (hi - lo)) * (f.y1 - f.y0);
  const step = niceCeil((hi - lo) / 3);
  // Whole dollars for big steps; otherwise as many decimals as the step needs, at least two.
  const digits = step >= 1 ? 0 : Math.max(2, Math.ceil(-Math.log10(step) - 1e-9));
  const ticks = [];
  for (let k = Math.ceil(lo / step); k * step <= hi + step * 1e-9; k++) {
    const v = k * step;
    ticks.push({ y: y(v), label: v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) });
  }
  const points = [];
  cols.forEach((c, i) => { if (c.price != null) points.push({ i, x: f.cx(i), y: y(c.price) }); });
  return { hasData: true, ticks, points, line: linePath(points.map((p) => [p.x, p.y])) };
}

// Labels for the time axis the three charts share.
export function timeLabels(cols, f, withSec) {
  const a = Math.round(f.n / 3), b = Math.round((2 * f.n) / 3);
  return [
    { x: f.x0, anchor: 'start', text: clock(cols[0].t0, withSec) },
    { x: f.x0 + f.slot * a, anchor: 'middle', text: clock(cols[a].t0, withSec) },
    { x: f.x0 + f.slot * b, anchor: 'middle', text: clock(cols[b].t0, withSec) },
    { x: f.x1, anchor: 'end', text: 'now' },
  ];
}
