// Turns the trades held for each exchange into exactly what the screen prints:
// the status line, the headline, the chart columns and the trade list.

import { clock, fmtSignedAmount, fmtCount, fmtPrice, fmtStep, fmtUsd, signOf } from '../utils/format.js';
import FC from './flow-core.js';

export const N_COLS = 30;   // columns per chart, whatever the window
export const TAPE_ROWS = 50;

export const WINDOWS = [
  { label: '1m', long: '1 min', sec: 60, col: '2 sec' },
  { label: '5m', long: '5 min', sec: 300, col: '10 sec' },
  { label: '15m', long: '15 min', sec: 900, col: '30 sec' },
  { label: '1h', long: '1 hour', sec: 3600, col: '2 min' },
];
export const COINS = FC.COINS;

// The trade size choices for a coin: everything, then each of that coin's own steps and up.
export function sizesFor(coin) {
  return [{ cls: 0, label: 'All', long: '' }].concat(
    coin.edges.map((edge, i) => ({ cls: i + 1, label: fmtStep(edge) + '+', long: 'trades of ' + edge.toLocaleString('en-US') + ' ' + coin.id + ' and up' })),
  );
}
// Bitcoin's, for callers that do not name a coin.
export const SIZES = sizesFor(COINS[0]);

const MINUS = '−';

// The line at the top always names the exchanges whose trades are being counted right now.
export function statusLine(choice, venues) {
  const liveNames = venues.filter((v, i) => choice.rows[i].use && v.state === 'live').map((v) => v.name);
  if (liveNames.length) return { state: 'live', text: 'Live · ' + liveNames.join(' + ') };
  if (venues.some((v) => v.state !== 'offline')) return { state: 'connecting', text: 'Connecting…' };
  return { state: 'offline', text: 'Offline · retrying' };
}

// Says so plainly when the numbers are missing something the reader would expect.
// A second exchange that is simply not counted yet needs no note: the status names what is.
export function noteLine(choice, venues) {
  const parts = [];
  const latest = (rows) => rows.reduce((m, r) => Math.max(m, r.since), 0);
  if (choice.fallback) {
    const up = choice.rows.filter((r) => r.up);
    parts.push(up.length
      ? 'Trades before ' + clock(latest(up), true) + ' could not be loaded.'
      : 'Offline. The numbers below stop at the last trade received.');
  } else {
    const main = choice.rows[0];
    if (!main.use) {
      const others = venues.filter((v, i) => choice.rows[i].use).map((v) => v.name).join(' + ');
      parts.push(venues[0].name + (main.up ? '’s earlier trades could not be loaded' : ' is offline') + ', so this shows ' + others + ' only.');
    }
    const loading = choice.rows.filter((r) => r.use && r.loading && !r.covered);
    if (loading.length) parts.push('Loading earlier trades. Complete from ' + clock(latest(loading), true) + ' so far.');
  }
  return parts.length ? parts.join(' ') : null;
}

export function priceView(sum, win) {
  if (sum.lastPrice == null) return { text: '—', sign: 0, change: '' };
  if (!sum.firstPrice) return { text: fmtPrice(sum.lastPrice), sign: 0, change: '' };
  const pct = ((sum.lastPrice - sum.firstPrice) / sum.firstPrice) * 100;
  const txt = Math.abs(pct).toFixed(2);
  const sign = /[1-9]/.test(txt) ? Math.sign(pct) : 0;
  return { text: fmtPrice(sum.lastPrice), sign, change: (sign > 0 ? '+' : sign < 0 ? MINUS : '') + txt + '% in ' + win.long };
}

// The headline: coin bought minus coin sold over the window, and how the volume splits.
export function netFlowView(sum, win, size) {
  const title = 'Net flow · last ' + win.long + (size.long ? ' · ' + size.long : '');
  if (!(sum.buy + sum.sell > 0)) {
    return { title, value: '—', sign: 0, sub: size.long ? 'No trades of this size in the window yet.' : 'Waiting for trades…', split: null };
  }
  const sign = signOf(sum.net);
  const buyPct = Math.round(sum.buyShare * 100), sellPct = 100 - buyPct;
  // A side too thin to hold its percentage prints none; the figures beside the bar still carry it.
  const label = (pct) => (pct >= 15 ? pct + '%' : '');
  return {
    title, sign,
    value: fmtSignedAmount(sum.net),
    sub: sign > 0 ? 'More bought than sold, by about ' + fmtUsd(sum.netUsd)
      : sign < 0 ? 'More sold than bought, by about ' + fmtUsd(sum.netUsd)
      : 'Buying and selling are level.',
    split: { buyPct, sellPct, buyLabel: label(buyPct), sellLabel: label(sellPct) },
  };
}

export function tapeSubtitle(shown, total) {
  if (!shown) return '';
  return total > shown
    ? 'Latest ' + shown + ' of ' + total.toLocaleString('en-US') + ', newest first'
    : fmtCount(shown, 'trade') + ', newest first';
}

// venues: listed in the order price is taken from; each has
// { key, name, state, downSince, syncing, coverFrom, syncReached, store }.
export function buildView(venues, nowMs, win, size, coin = COINS[0]) {
  const series = venues.map((v) => v.store.series(nowMs, win.sec, N_COLS, size.cls));
  const choice = FC.chooseVenues(venues, series[0][0].t0, nowMs);
  const used = venues.filter((v, i) => choice.rows[i].use);
  const cols = FC.mergeSeries(series.filter((s, i) => choice.rows[i].use));
  const sum = FC.summarize(cols);
  const rows = FC.mergeTapes(used.map((v) => v.store.tape(sum.from, size.cls, TAPE_ROWS)), TAPE_ROWS);
  // A coin on one exchange only: say so, since the status line then names just that one.
  const only = coin.bitstamp ? null : 'Bitstamp does not list ' + coin.id + ', so this is Coinbase only.';
  const note = [noteLine(choice, venues), only].filter(Boolean).join(' ') || null;
  return {
    coin: coin.id,
    status: statusLine(choice, venues),
    note,
    price: priceView(sum, win),
    net: netFlowView(sum, win, size),
    cols,
    sum,
    tape: { rows, subtitle: tapeSubtitle(rows.length, sum.nBuy + sum.nSell) },
  };
}
