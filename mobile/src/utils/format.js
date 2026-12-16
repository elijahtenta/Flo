// How numbers and times are written on screen.

const MINUS = '−';
const pad2 = (n) => (n < 10 ? '0' : '') + n;

// Local time of day.
export function clock(ms, withSec) {
  const d = new Date(ms);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + (withSec ? ':' + pad2(d.getSeconds()) : '');
}

// Unsigned BTC amount; fewer decimals as it gets larger.
export function fmtBtc(v) {
  const a = Math.abs(v);
  const d = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : 3;
  return a.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

// Sign of the figure as it will be printed, so a net of 0.0002 is "0.000" and not "+0.000".
export function signOf(v) {
  return /[1-9]/.test(fmtBtc(v)) ? Math.sign(v) : 0;
}

export function fmtSignedBtc(v) {
  const s = signOf(v);
  return (s > 0 ? '+' : s < 0 ? MINUS : '') + fmtBtc(v);
}

// Unsigned, shortened dollar amount.
export function fmtUsd(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return '$' + (a / 1e9).toFixed(1) + 'B';
  if (a >= 1e6) return '$' + (a / 1e6).toFixed(1) + 'M';
  if (a >= 1e4) return '$' + Math.round(a / 1e3) + 'K';
  if (a >= 1e3) return '$' + (a / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(a);
}

export const fmtPriceBare = (p) => p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtPrice = (p) => '$' + fmtPriceBare(p);

// Size of one trade.
export function fmtSize(s) {
  if (s >= 100) return s.toFixed(2);
  if (s >= 0.0001) return s.toFixed(4);
  return '<0.0001';
}

export const fmtCount = (n, word) => n.toLocaleString('en-US') + ' ' + word + (n === 1 ? '' : 's');

// Signed tick label for an axis that crosses zero.
export function fmtAxis(v) {
  const a = Math.abs(v);
  const s = a >= 1000 ? a.toLocaleString('en-US', { maximumFractionDigits: 0 }) : String(+a.toPrecision(3));
  return v > 0 ? '+' + s : v < 0 ? MINUS + s : '0';
}

// Smallest of 1, 2, 5 times a power of ten that is at least v.
export function niceCeil(v) {
  if (!(v > 0)) return 0;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
}
