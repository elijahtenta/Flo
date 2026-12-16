'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeCoinbaseMatch,
  normalizeCoinbaseRest,
  normalizeBitstampLive,
  normalizeBitstampRest,
  sizeClass,
  groupTrades,
  PrintGrouper,
  TradeLedger,
  FlowStore,
  mergeSeries,
  mergeTapes,
  chooseVenues,
  downloadCoinbaseHistory,
  summarize,
  COINS,
  coinById,
  isCoinbaseTradeFor,
  isBitstampTradeFor,
  coinbaseTradesUrl,
  bitstampHistoryUrl,
  buildCoins,
  stepsForPrice,
  searchCoins,
  rememberCoin,
} = require('../flow-core.js');

// 2027-01-15T08:00:00Z. Divisible by every bucket size the app uses (2, 10, 30, 120 s).
const T0 = 1800000000000;

function closeTo(actual, expected, msg) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${msg || 'value'}: expected ${expected}, got ${actual}`);
}

// ---------- reading the exchanges' messages ----------

test('a Coinbase match whose resting order was a sell counts as a buy', () => {
  const t = normalizeCoinbaseMatch({
    type: 'match', trade_id: 1183429501,
    maker_order_id: 'be90bee3', taker_order_id: 'ca7a8b5a',
    side: 'sell', size: '0.25000000', price: '47469.74',
    product_id: 'BTC-USD', sequence: 141771957718, time: '2026-12-12T07:55:34.593310Z',
  });
  assert.equal(t.side, 'buy');
  assert.equal(t.venue, 'coinbase');
  assert.equal(t.id, 1183429501);
  assert.equal(t.size, 0.25);
  assert.equal(t.price, 47469.74);
  assert.equal(t.ts, Date.UTC(2026, 11, 12, 7, 55, 34, 593));
});

test('a Coinbase match whose resting order was a buy counts as a sell', () => {
  const t = normalizeCoinbaseMatch({
    type: 'match', trade_id: 7, side: 'buy', size: '1', price: '100',
    product_id: 'BTC-USD', time: '2026-12-12T07:55:34.000000Z',
  });
  assert.equal(t.side, 'sell');
});

test('a Coinbase history row is read the same way as a live match', () => {
  const t = normalizeCoinbaseRest({
    trade_id: 1183428227, side: 'sell', size: '0.02187303',
    price: '47458.35000000', time: '2026-12-12T07:51:56.246976Z',
  });
  assert.deepEqual(
    { venue: t.venue, id: t.id, side: t.side, size: t.size, price: t.price, ts: t.ts },
    { venue: 'coinbase', id: 1183428227, side: 'buy', size: 0.02187303, price: 47458.35, ts: Date.UTC(2026, 11, 12, 7, 51, 56, 246) },
  );
});

test('Coinbase fills from one order share a grouping key; another order does not', () => {
  const a = normalizeCoinbaseRest({ trade_id: 1, side: 'buy', size: '1', price: '100', time: '2026-12-12T07:51:56.246976Z' });
  const b = normalizeCoinbaseRest({ trade_id: 2, side: 'buy', size: '1', price: '99', time: '2026-12-12T07:51:56.246976Z' });
  const c = normalizeCoinbaseRest({ trade_id: 3, side: 'buy', size: '1', price: '99', time: '2026-12-12T07:51:56.246977Z' });
  assert.equal(a.key, b.key);
  assert.notEqual(a.key, c.key);
});

test('a live Bitstamp trade of type 0 is a buy, timed from its microsecond stamp', () => {
  const t = normalizeBitstampLive({
    id: 699592146, timestamp: '1797062075', amount: 0.5, amount_str: '0.50000000',
    price: 47458.92, price_str: '47458.92', type: 0,
    microtimestamp: '1797062075123000', buy_order_id: 111, sell_order_id: 222,
  });
  assert.deepEqual(
    { venue: t.venue, id: t.id, side: t.side, size: t.size, price: t.price, ts: t.ts },
    { venue: 'bitstamp', id: 699592146, side: 'buy', size: 0.5, price: 47458.92, ts: 1797062075123 },
  );
});

test('a live Bitstamp trade of type 1 is a sell', () => {
  const t = normalizeBitstampLive({
    id: 5, timestamp: '1797062075', amount_str: '0.1', price_str: '47000', type: 1,
    microtimestamp: '1797062075000000', buy_order_id: 1, sell_order_id: 2,
  });
  assert.equal(t.side, 'sell');
});

test('a Bitstamp history row is read with its time in seconds and type as text', () => {
  const t = normalizeBitstampRest({ amount: '0.04266401', date: '1797058483', price: '47577.68', tid: '699537436', type: '1' });
  assert.deepEqual(
    { venue: t.venue, id: t.id, side: t.side, size: t.size, price: t.price, ts: t.ts },
    { venue: 'bitstamp', id: 699537436, side: 'sell', size: 0.04266401, price: 47577.68, ts: 1797058483000 },
  );
});

// ---------- trade size classes ----------

test('trade sizes fall into four classes at 0.01, 0.1 and 1 BTC', () => {
  assert.equal(sizeClass(0.0099), 0);
  assert.equal(sizeClass(0.01), 1);
  assert.equal(sizeClass(0.0999), 1);
  assert.equal(sizeClass(0.1), 2);
  assert.equal(sizeClass(0.999), 2);
  assert.equal(sizeClass(1), 3);
  assert.equal(sizeClass(25), 3);
});

// ---------- one order that fills in pieces is one print ----------

const fill = (o) => Object.assign({ venue: 'coinbase', side: 'buy', key: 'k1', ts: T0, size: 1, price: 100 }, o);

test('fills from one order merge into one print with the total size and average price', () => {
  const prints = groupTrades([
    fill({ id: 1, size: 0.25, price: 100 }),
    fill({ id: 2, size: 0.75, price: 104 }),
  ]);
  assert.equal(prints.length, 1);
  assert.equal(prints[0].size, 1);
  closeTo(prints[0].price, 103, 'average price'); // (0.25*100 + 0.75*104) / 1
  assert.equal(prints[0].fills, 2);
  assert.equal(prints[0].side, 'buy');
  assert.equal(prints[0].venue, 'coinbase');
  assert.equal(prints[0].ts, T0);
});

test('fills with different keys, sides or venues stay separate prints', () => {
  const prints = groupTrades([
    fill({ id: 1, key: 'k1', side: 'buy' }),
    fill({ id: 2, key: 'k2', side: 'buy' }),
    fill({ id: 3, key: 'k2', side: 'sell' }),
    fill({ id: 4, key: 'k2', side: 'sell', venue: 'bitstamp' }),
  ]);
  assert.deepEqual(prints.map((p) => [p.venue, p.side, p.size]), [
    ['coinbase', 'buy', 1], ['coinbase', 'buy', 1], ['coinbase', 'sell', 1], ['bitstamp', 'sell', 1],
  ]);
});

test('the live grouper holds a print until its hold time passes, merging fills that arrive meanwhile', () => {
  const out = [];
  const g = new PrintGrouper({ holdMs: 150, onPrint: (p) => out.push(p) });
  g.push(fill({ id: 1, size: 0.4 }), 1000);
  g.push(fill({ id: 2, size: 0.6 }), 1040);
  g.flushDue(1100);
  assert.equal(out.length, 0, 'still held at 100 ms');
  g.flushDue(1150);
  assert.equal(out.length, 1);
  assert.equal(out[0].size, 1);
  assert.equal(out[0].fills, 2);
});

test('the live grouper emits the held print as soon as a different order arrives', () => {
  const out = [];
  const g = new PrintGrouper({ holdMs: 150, onPrint: (p) => out.push(p) });
  g.push(fill({ id: 1, key: 'k1', size: 0.4 }), 1000);
  g.push(fill({ id: 2, key: 'k2', size: 0.6 }), 1010);
  assert.deepEqual(out.map((p) => p.size), [0.4]);
  g.flushDue(1160);
  assert.deepEqual(out.map((p) => p.size), [0.4, 0.6]);
});

// ---------- never counting a trade twice ----------

test('the ledger accepts a trade id once and rejects a repeat', () => {
  const l = new TradeLedger();
  assert.equal(l.accept(100), true);
  assert.equal(l.accept(100), false);
  assert.equal(l.accept(101), true);
});

test('after history is filled up to an id, anything at or below it is rejected, newer ids are not', () => {
  const l = new TradeLedger();
  l.beginSync();
  l.accept(205); // arrived live while history was loading
  l.accept(200); // newest row of the history download
  l.accept(199);
  l.completeSync(200);
  assert.equal(l.accept(150), false, 'older than the filled range');
  assert.equal(l.accept(200), false);
  assert.equal(l.accept(205), false, 'live trade seen during the download');
  assert.equal(l.accept(206), true);
});

test('while history is loading, older ids that have not been seen are still accepted', () => {
  const l = new TradeLedger();
  l.accept(500);
  l.completeSync(500);
  l.beginSync();
  assert.equal(l.accept(900), true, 'live trade after reconnect');
  assert.equal(l.accept(700), true, 'gap row from the history download');
  assert.equal(l.accept(500), false, 'already had this one before the gap');
});

test('the ledger keeps rejecting repeats after a long run of live trades', () => {
  const l = new TradeLedger();
  for (let id = 1; id <= 30000; id++) l.accept(id);
  assert.equal(l.accept(29999), false);
  assert.equal(l.accept(12), false);
  assert.equal(l.accept(30001), true);
});

// ---------- the numbers on screen ----------

const print = (o) => Object.assign({ venue: 'coinbase', side: 'buy', size: 1, price: 100, fills: 1, ts: T0 }, o);

// now = T0 + 25 s, 60 s window in 6 columns of 10 s:
// columns cover T0-30..T0-20, T0-20..T0-10, T0-10..T0, T0..T0+10, T0+10..T0+20, T0+20..T0+30
const NOW = T0 + 25000;

test('each column adds up what was bought and sold in its time slice', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 + 1000, side: 'buy', size: 0.5 }));
  s.addPrint(print({ ts: T0 + 9999, side: 'buy', size: 0.25 }));
  s.addPrint(print({ ts: T0 + 3000, side: 'sell', size: 0.2 }));
  s.addPrint(print({ ts: T0 + 12000, side: 'sell', size: 2 }));
  const cols = s.series(NOW, 60, 6, 0);
  assert.equal(cols.length, 6);
  assert.deepEqual(cols.map((c) => c.t0), [T0 - 30000, T0 - 20000, T0 - 10000, T0, T0 + 10000, T0 + 20000]);
  assert.equal(cols[5].t1, T0 + 30000);
  closeTo(cols[3].buy, 0.75, 'bought in column 3');
  closeTo(cols[3].sell, 0.2, 'sold in column 3');
  closeTo(cols[3].net, 0.55, 'net in column 3');
  closeTo(cols[4].buy, 0, 'bought in column 4');
  closeTo(cols[4].sell, 2, 'sold in column 4');
  closeTo(cols[4].net, -2, 'net in column 4');
  assert.deepEqual([cols[0].buy, cols[0].sell, cols[5].buy, cols[5].sell], [0, 0, 0, 0]);
});

test('the running net flow accumulates column by column from zero', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 - 25000, side: 'buy', size: 1 }));
  s.addPrint(print({ ts: T0 + 1000, side: 'sell', size: 3 }));
  s.addPrint(print({ ts: T0 + 21000, side: 'buy', size: 0.5 }));
  const cum = s.series(NOW, 60, 6, 0).map((c) => c.cum);
  [1, 1, 1, -2, -2, -1.5].forEach((want, i) => closeTo(cum[i], want, `running net at column ${i}`));
});

test('a minimum trade size leaves smaller prints out of the columns', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 + 1000, side: 'buy', size: 0.005 }));
  s.addPrint(print({ ts: T0 + 2000, side: 'buy', size: 0.05 }));
  s.addPrint(print({ ts: T0 + 3000, side: 'buy', size: 0.5 }));
  s.addPrint(print({ ts: T0 + 4000, side: 'sell', size: 5 }));
  const at = (cls) => s.series(NOW, 60, 6, cls)[3];
  closeTo(at(0).buy, 0.555, 'all sizes');
  closeTo(at(1).buy, 0.55, '0.01 and up');
  closeTo(at(2).buy, 0.5, '0.1 and up');
  closeTo(at(3).buy, 0, '1 and up');
  closeTo(at(3).sell, 5, '1 and up, sold');
});

test('columns count prints and dollar value on each side', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 + 1000, side: 'buy', size: 0.5, price: 40000 }));
  s.addPrint(print({ ts: T0 + 2000, side: 'buy', size: 0.25, price: 44000 }));
  s.addPrint(print({ ts: T0 + 3000, side: 'sell', size: 1, price: 42000 }));
  const c = s.series(NOW, 60, 6, 0)[3];
  assert.equal(c.nBuy, 2);
  assert.equal(c.nSell, 1);
  closeTo(c.buyUsd, 31000, 'bought in dollars'); // 0.5*40000 + 0.25*44000
  closeTo(c.sellUsd, 42000, 'sold in dollars');
});

test('price is the last trade in each column and carries forward through quiet columns', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 - 15000, price: 100 }));
  s.addPrint(print({ ts: T0 - 12000, price: 101 }));
  s.addPrint(print({ ts: T0 + 11000, price: 105 }));
  const px = s.series(NOW, 60, 6, 0).map((c) => c.price);
  assert.deepEqual(px, [null, 101, 101, 101, 105, 105]);
});

test('an older trade loaded later does not replace a newer price in the same second', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 + 1900, price: 105 }));
  s.addPrint(print({ ts: T0 + 1100, price: 100 })); // history arriving after the live trade
  assert.equal(s.series(NOW, 60, 6, 0)[3].price, 105);
});

// One store per exchange; a window's numbers are the stores that fully cover it, added together.

test('merging two exchanges adds their columns and recomputes the running net', () => {
  const cb = new FlowStore();
  const bs = new FlowStore();
  cb.addPrint(print({ venue: 'coinbase', ts: T0 - 25000, side: 'buy', size: 1, price: 100 }));
  cb.addPrint(print({ venue: 'coinbase', ts: T0 + 1000, side: 'sell', size: 3, price: 100 }));
  bs.addPrint(print({ venue: 'bitstamp', ts: T0 + 2000, side: 'buy', size: 0.5, price: 200 }));
  bs.addPrint(print({ venue: 'bitstamp', ts: T0 + 21000, side: 'buy', size: 2, price: 200 }));
  const cols = mergeSeries([cb.series(NOW, 60, 6, 0), bs.series(NOW, 60, 6, 0)]);
  assert.equal(cols.length, 6);
  assert.deepEqual([cols[3].t0, cols[3].t1], [T0, T0 + 10000]);
  closeTo(cols[3].buy, 0.5, 'bought in column 3');
  closeTo(cols[3].sell, 3, 'sold in column 3');
  closeTo(cols[3].net, -2.5, 'net in column 3');
  closeTo(cols[3].buyUsd, 100, 'bought in dollars'); // 0.5 * 200
  closeTo(cols[3].sellUsd, 300, 'sold in dollars');
  assert.equal(cols[3].nBuy, 1);
  assert.equal(cols[3].nSell, 1);
  [1, 1, 1, -1.5, -1.5, 0.5].forEach((want, i) => closeTo(cols[i].cum, want, `running net at column ${i}`));
});

test('a merged window takes its price from the first exchange listed that has one', () => {
  const cb = new FlowStore();
  const bs = new FlowStore();
  cb.addPrint(print({ venue: 'coinbase', ts: T0 + 1000, price: 100 }));
  bs.addPrint(print({ venue: 'bitstamp', ts: T0 - 15000, price: 130 }));
  bs.addPrint(print({ venue: 'bitstamp', ts: T0 + 5000, price: 131 }));
  const px = mergeSeries([cb.series(NOW, 60, 6, 0), bs.series(NOW, 60, 6, 0)]).map((c) => c.price);
  assert.deepEqual(px, [null, null, null, 100, 100, 100]);
});

test('a merged window falls back to the next exchange when the first has no price', () => {
  const cb = new FlowStore();
  const bs = new FlowStore();
  bs.addPrint(print({ venue: 'bitstamp', ts: T0 + 5000, price: 130 }));
  const px = mergeSeries([cb.series(NOW, 60, 6, 0), bs.series(NOW, 60, 6, 0)]).map((c) => c.price);
  assert.deepEqual(px, [null, null, null, 130, 130, 130]);
});

test('merging tapes interleaves them newest first and keeps the limit', () => {
  const cb = new FlowStore();
  const bs = new FlowStore();
  cb.addPrint(print({ venue: 'coinbase', ts: T0 + 1000, size: 0.5 }));
  cb.addPrint(print({ venue: 'coinbase', ts: T0 + 4000, size: 0.6 }));
  bs.addPrint(print({ venue: 'bitstamp', ts: T0 + 3000, size: 0.7 }));
  bs.addPrint(print({ venue: 'bitstamp', ts: T0 + 5000, size: 0.8 }));
  const all = mergeTapes([cb.tape(0, 0, 10), bs.tape(0, 0, 10)], 10);
  assert.deepEqual(all.map((p) => [p.venue, p.size]), [['bitstamp', 0.8], ['coinbase', 0.6], ['bitstamp', 0.7], ['coinbase', 0.5]]);
  assert.deepEqual(mergeTapes([cb.tape(0, 0, 10), bs.tape(0, 0, 10)], 3).map((p) => p.size), [0.8, 0.6, 0.7]);
});

test('the summary totals the columns and gives the buy share', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 - 25000, side: 'buy', size: 3, price: 100 }));
  s.addPrint(print({ ts: T0 + 1000, side: 'sell', size: 1, price: 100 }));
  s.addPrint(print({ ts: T0 + 21000, side: 'sell', size: 1, price: 110 }));
  const sum = summarize(s.series(NOW, 60, 6, 0));
  closeTo(sum.buy, 3, 'bought');
  closeTo(sum.sell, 2, 'sold');
  closeTo(sum.net, 1, 'net');
  closeTo(sum.buyShare, 0.6, 'buy share');
  closeTo(sum.netUsd, 90, 'net dollars'); // 300 bought - (100 + 110) sold
  assert.equal(sum.nBuy, 1);
  assert.equal(sum.nSell, 2);
  assert.equal(sum.from, T0 - 30000);
  assert.equal(sum.firstPrice, 100);
  assert.equal(sum.lastPrice, 110);
});

test('the summary has no buy share when nothing traded', () => {
  const sum = summarize(new FlowStore().series(NOW, 60, 6, 0));
  assert.equal(sum.buyShare, null);
  assert.equal(sum.buy, 0);
  assert.equal(sum.sell, 0);
  assert.equal(sum.lastPrice, null);
});

test('the tape lists prints newest first, from a start time, at or above a size class, up to a limit', () => {
  const s = new FlowStore();
  s.addPrint(print({ ts: T0 + 1000, size: 0.5 }));
  s.addPrint(print({ ts: T0 + 3000, size: 2 }));
  s.addPrint(print({ ts: T0 + 2000, size: 0.05 }));
  s.addPrint(print({ ts: T0 - 40000, size: 9 })); // before the start time
  s.addPrint(print({ ts: T0 + 4000, size: 0.001 }));
  assert.deepEqual(s.tape(T0 - 30000, 0, 10).map((p) => p.size), [0.001, 2, 0.05, 0.5]);
  assert.deepEqual(s.tape(T0 - 30000, 2, 10).map((p) => p.size), [2, 0.5]);
  assert.deepEqual(s.tape(T0 - 30000, 1, 2).map((p) => p.size), [2, 0.05]);
});

test('data older than the retention time is dropped', () => {
  const s = new FlowStore({ retentionSec: 60 });
  s.addPrint(print({ ts: T0 - 100000, side: 'buy', size: 7 }));
  s.addPrint(print({ ts: T0 + 1000, side: 'buy', size: 1 }));
  s.prune(T0 + 25000);
  const cols = s.series(T0 + 25000, 240, 6, 0); // 40 s columns reaching back past the dropped print
  closeTo(cols.reduce((a, c) => a + c.buy, 0), 1, 'only the recent print remains');
  assert.deepEqual(s.tape(0, 0, 10).map((p) => p.size), [1]);
});

test('a print older than the retention time is ignored when it arrives', () => {
  const s = new FlowStore({ retentionSec: 60 });
  s.addPrint(print({ ts: T0 + 1000, size: 1 }));
  s.prune(T0 + 25000);
  s.addPrint(print({ ts: T0 - 100000, size: 7 }));
  assert.deepEqual(s.tape(0, 0, 10).map((p) => p.size), [1]);
});

// ---------- which exchanges count for a window ----------

// The window on screen starts at FROM; "now" is ten minutes later.
const FROM = T0, AT = T0 + 600000;
const venue = (o) => Object.assign({ key: 'coinbase', state: 'live', downSince: null, syncing: false, coverFrom: T0 - 60000, syncReached: null }, o);
const used = (list, from = FROM, now = AT) => chooseVenues(list, from, now).rows.filter((r) => r.use).map((r) => r.key);

test('exchanges that are live and loaded for the whole window are all counted', () => {
  const res = chooseVenues([venue({ key: 'coinbase' }), venue({ key: 'bitstamp' })], FROM, AT);
  assert.deepEqual(res.rows.filter((r) => r.use).map((r) => r.key), ['coinbase', 'bitstamp']);
  assert.equal(res.fallback, false);
});

test('an exchange whose trades only start partway through the window is left out', () => {
  const list = [venue({ key: 'coinbase' }), venue({ key: 'bitstamp', coverFrom: FROM + 120000 })];
  const res = chooseVenues(list, FROM, AT);
  assert.deepEqual(res.rows.map((r) => [r.key, r.use]), [['coinbase', true], ['bitstamp', false]]);
  assert.equal(res.rows[1].since, FROM + 120000);
});

test('the same exchange counts again once the window starts after its first trade', () => {
  const list = [venue({ key: 'coinbase' }), venue({ key: 'bitstamp', coverFrom: FROM + 120000 })];
  assert.deepEqual(used(list, FROM + 120000), ['coinbase', 'bitstamp']);
});

test('an exchange still downloading its history is counted, and reports how far back it has got', () => {
  const list = [venue({ key: 'coinbase', syncing: true, coverFrom: null, syncReached: FROM + 300000 })];
  const res = chooseVenues(list, FROM, AT);
  assert.deepEqual(res.rows.map((r) => [r.use, r.loading, r.since]), [[true, true, FROM + 300000]]);
  assert.equal(res.fallback, false);
});

test('an exchange that only just dropped is still counted; one down for a while is not', () => {
  const blip = venue({ key: 'bitstamp', state: 'offline', downSince: AT - 3000 });
  const gone = venue({ key: 'bitstamp', state: 'offline', downSince: AT - 30000 });
  assert.deepEqual(used([venue(), blip]), ['coinbase', 'bitstamp']);
  assert.deepEqual(used([venue(), gone]), ['coinbase']);
});

test('when no exchange qualifies, everything on hand is shown and flagged as incomplete', () => {
  const list = [
    venue({ key: 'coinbase', coverFrom: FROM + 120000 }),
    venue({ key: 'bitstamp', state: 'offline', downSince: AT - 30000 }),
  ];
  const res = chooseVenues(list, FROM, AT);
  assert.deepEqual(res.rows.map((r) => r.use), [true, true]);
  assert.equal(res.fallback, true);
});

// ---------- downloading Coinbase history so that it joins up with the live stream ----------

const BASE_TS = Date.UTC(2026, 11, 12, 8, 0, 0);
// One history row per id; id n traded n seconds after BASE_TS.
const histRow = (id) => ({ trade_id: id, side: 'buy', size: '1.00000000', price: '100.00000000', time: new Date(BASE_TS + id * 1000).toISOString().replace('.000Z', '.000000Z') });
const histPage = (...ids) => ids.map(histRow);

// A stand-in for the network: answers each request from a script and records the URLs asked for.
function fakeNet(answer) {
  const urls = [];
  return {
    urls,
    fetchJson: async (url) => { urls.push(url); return answer(url, urls.length); },
    sleep: async () => {},
  };
}
function download(net, o = {}) {
  const pages = [];
  return downloadCoinbaseHistory(Object.assign({
    fetchJson: net.fetchJson, sleep: net.sleep,
    firstLiveId: () => 105, floorId: 0, horizonMs: 0,
    onPage: (trades) => pages.push(trades.map((t) => t.id)),
  }, o)).then((result) => ({ result, pages }));
}
const firstPageCalls = (net) => net.urls.filter((u) => !u.includes('after=')).length;

test('a stale first page of history is fetched again until it reaches the live stream', async () => {
  // Live started at id 105. The first reply is stale (stops at 100), the second is current.
  const net = fakeNet((url, n) => (url.includes('after=') ? [] : n === 1 ? histPage(100, 99) : histPage(104, 103, 102, 101, 100, 99)));
  const { result, pages } = await download(net);
  assert.deepEqual(pages, [[104, 103, 102, 101, 100, 99]]);
  assert.equal(result.meetsLive, true);
  assert.equal(result.newestId, 104);
  assert.notEqual(net.urls[0], net.urls[1], 'each first-page request must be unique, or a cache answers it again');
});

test('history walks back a page at a time until it meets trades already counted', async () => {
  const net = fakeNet((url) => (url.includes('after=102') ? histPage(101, 100, 99) : url.includes('after=') ? histPage(98, 97) : histPage(104, 103, 102)));
  const { result, pages } = await download(net, { floorId: 100 });
  assert.deepEqual(pages, [[104, 103, 102], [101, 100, 99]]);
  assert.equal(result.closed, true);
  assert.equal(net.urls.length, 2);
  assert.equal(result.reachedTs, BASE_TS + 99000);
});

test('history stops at the horizon when there is nothing older worth keeping', async () => {
  const net = fakeNet((url) => (url.includes('after=') ? histPage(101, 100) : histPage(104, 103, 102)));
  const { result, pages } = await download(net, { horizonMs: BASE_TS + 102500 });
  assert.deepEqual(pages, [[104, 103, 102]]);
  assert.equal(result.closed, false);
  assert.equal(result.reachedTs, BASE_TS + 102000);
  assert.equal(net.urls.length, 1);
});

test('if history never catches up with the live stream, the download says so after a few tries', async () => {
  const net = fakeNet((url) => (url.includes('after=') ? [] : histPage(100, 99)));
  const { result, pages } = await download(net, { maxTries: 3 });
  assert.equal(firstPageCalls(net), 4);
  assert.equal(result.meetsLive, false);
  assert.deepEqual(pages, [[100, 99]]);
});

test('history that already reaches the live stream is taken on the first try', async () => {
  const net = fakeNet((url) => (url.includes('after=') ? [] : histPage(104, 103)));
  const { result } = await download(net);
  assert.equal(firstPageCalls(net), 1);
  assert.equal(result.meetsLive, true);
});

test('with no live trade to compare against, the first page is taken as it comes', async () => {
  const net = fakeNet((url) => (url.includes('after=') ? [] : histPage(100, 99)));
  const { result, pages } = await download(net, { firstLiveId: () => null });
  assert.equal(firstPageCalls(net), 1);
  assert.equal(result.meetsLive, true);
  assert.deepEqual(pages, [[100, 99]]);
});

test('a download belonging to an old connection stops as soon as it notices', async () => {
  const net = fakeNet(() => histPage(104, 103));
  await assert.rejects(download(net, { isCurrent: () => false }), /superseded/);
});

// ---------- more than one coin ----------

test('the coin list starts with Bitcoin, and every coin names its market on both exchanges', () => {
  assert.equal(COINS[0].id, 'BTC');
  assert.deepEqual(COINS.map((c) => c.id), ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE']);
  for (const c of COINS) {
    assert.equal(c.coinbase, c.id + '-USD');
    assert.equal(c.bitstamp, c.id.toLowerCase() + 'usd');
    assert.equal(c.edges.length, 3);
    assert.ok(c.edges[0] > 0 && c.edges[0] < c.edges[1] && c.edges[1] < c.edges[2], c.id + ' steps go up');
  }
});

test('an unknown or missing coin choice falls back to Bitcoin', () => {
  assert.equal(coinById('ETH').coinbase, 'ETH-USD');
  assert.equal(coinById('nope').id, 'BTC');
  assert.equal(coinById(undefined).id, 'BTC');
});

test('a Coinbase match for another market is read the same way as a Bitcoin one', () => {
  const eth = normalizeCoinbaseMatch({
    type: 'match', trade_id: 863878050, side: 'buy', size: '0.00333005', price: '1364.51000000',
    product_id: 'ETH-USD', time: '2026-12-16T14:17:40.400792Z',
  });
  assert.deepEqual(
    { venue: eth.venue, id: eth.id, side: eth.side, size: eth.size, price: eth.price, ts: eth.ts },
    { venue: 'coinbase', id: 863878050, side: 'sell', size: 0.00333005, price: 1364.51, ts: Date.UTC(2026, 11, 16, 14, 17, 40, 400) },
  );
  const doge = normalizeCoinbaseRest({ trade_id: 9, side: 'sell', size: '125000.5', price: '0.04364', time: '2026-12-16T14:17:41.000000Z' });
  assert.equal(doge.side, 'buy');
  assert.equal(doge.size, 125000.5);
  assert.equal(doge.price, 0.04364);
});

test('a Bitstamp trade for another market is read the same way as a Bitcoin one', () => {
  const live = normalizeBitstampLive({
    id: 401, type: 1, amount: 12.5, amount_str: '12.50000000', price: 54.93, price_str: '54.93',
    microtimestamp: '1797430660400000', buy_order_id: 11, sell_order_id: 12,
  });
  assert.deepEqual(
    { venue: live.venue, id: live.id, side: live.side, size: live.size, price: live.price, ts: live.ts, key: live.key },
    { venue: 'bitstamp', id: 401, side: 'sell', size: 12.5, price: 54.93, ts: 1797430660400, key: 'o12' },
  );
  const rest = normalizeBitstampRest({ tid: '402', date: '1797430661', type: '0', amount: '2500.0', price: '0.7297' });
  assert.deepEqual({ side: rest.side, size: rest.size, price: rest.price, ts: rest.ts }, { side: 'buy', size: 2500, price: 0.7297, ts: 1797430661000 });
});

test('each coin has its own trade size steps', () => {
  const eth = coinById('ETH').edges, doge = coinById('DOGE').edges;
  assert.deepEqual([0.29, 0.3, 2.9, 3, 29, 30].map((s) => sizeClass(s, eth)), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([9999, 10000, 99999, 100000, 999999, 1000000].map((s) => sizeClass(s, doge)), [0, 1, 1, 2, 2, 3]);
  // Bitcoin's steps are unchanged, and are what is used when no coin is named.
  assert.deepEqual([0.009, 0.01, 0.1, 1].map((s) => sizeClass(s)), [0, 1, 2, 3]);
  assert.deepEqual(coinById('BTC').edges, [0.01, 0.1, 1]);
});

test('a store built for a coin sorts trades by that coin\'s steps', () => {
  const eth = new FlowStore({ edges: coinById('ETH').edges });
  const btc = new FlowStore();
  for (const s of [eth, btc]) s.addPrint(print({ ts: T0 + 1000, side: 'buy', size: 5 }));
  // Five ETH is a middling trade (3 to 30); five BTC is in the largest class (1 and up).
  closeTo(eth.series(NOW, 60, 6, 2)[3].buy, 5, 'ETH store, class 2 and up');
  closeTo(eth.series(NOW, 60, 6, 3)[3].buy, 0, 'ETH store, largest class only');
  closeTo(btc.series(NOW, 60, 6, 3)[3].buy, 5, 'BTC store, largest class only');
  assert.equal(eth.tape(T0, 0, 10)[0].cls, 2);
  assert.equal(btc.tape(T0, 0, 10)[0].cls, 3);
});

test('a live message counts only for the market its connection follows', () => {
  const ethMatch = { type: 'match', trade_id: 1, side: 'buy', size: '1', price: '1364', product_id: 'ETH-USD', time: '2026-12-16T14:17:40.000000Z' };
  assert.equal(isCoinbaseTradeFor(ethMatch, 'ETH-USD'), true);
  assert.equal(isCoinbaseTradeFor(Object.assign({}, ethMatch, { type: 'last_match' }), 'ETH-USD'), true);
  assert.equal(isCoinbaseTradeFor(ethMatch, 'BTC-USD'), false);
  assert.equal(isCoinbaseTradeFor({ type: 'match', trade_id: 2 }, 'BTC-USD'), false, 'no market named');
  assert.equal(isCoinbaseTradeFor({ type: 'heartbeat', product_id: 'ETH-USD' }, 'ETH-USD'), false);

  const solTrade = { event: 'trade', channel: 'live_trades_solusd', data: { id: 1, type: 0, amount: 1, price: 55, microtimestamp: '1797430660000000' } };
  assert.equal(isBitstampTradeFor(solTrade, 'solusd'), true);
  assert.equal(isBitstampTradeFor(solTrade, 'btcusd'), false);
  assert.equal(isBitstampTradeFor({ event: 'bts:subscription_succeeded', channel: 'live_trades_solusd', data: {} }, 'solusd'), false);
  assert.equal(isBitstampTradeFor({ event: 'trade', data: {} }, 'solusd'), false, 'no channel named');
});

test('switching coin never mixes one coin\'s trades into another\'s', () => {
  // One feed that carries both markets by mistake, read by a Bitcoin screen and then an ETH one.
  const stream = [
    { type: 'match', trade_id: 1, side: 'sell', size: '0.5', price: '43600', product_id: 'BTC-USD', time: new Date(T0 + 1000).toISOString() },
    { type: 'match', trade_id: 2, side: 'sell', size: '40', price: '1364', product_id: 'ETH-USD', time: new Date(T0 + 2000).toISOString() },
    { type: 'match', trade_id: 3, side: 'buy', size: '0.2', price: '43590', product_id: 'BTC-USD', time: new Date(T0 + 3000).toISOString() },
    { type: 'match', trade_id: 4, side: 'buy', size: '7', price: '1363', product_id: 'ETH-USD', time: new Date(T0 + 4000).toISOString() },
  ];
  const screen = (coin) => {
    const store = new FlowStore({ edges: coin.edges });
    const trades = stream.filter((m) => isCoinbaseTradeFor(m, coin.coinbase)).map(normalizeCoinbaseMatch);
    for (const p of groupTrades(trades)) store.addPrint(p);
    return summarize(store.series(NOW, 60, 6, 0));
  };
  const btc = screen(coinById('BTC')), eth = screen(coinById('ETH'));
  closeTo(btc.buy, 0.5, 'BTC bought'); closeTo(btc.sell, 0.2, 'BTC sold');
  closeTo(eth.buy, 40, 'ETH bought'); closeTo(eth.sell, 7, 'ETH sold');
  assert.equal(btc.nBuy + btc.nSell, 2);
  assert.equal(eth.nBuy + eth.nSell, 2);
  assert.equal(btc.lastPrice, 43590);
  assert.equal(eth.lastPrice, 1363);
});

test('history is downloaded from the chosen coin\'s market, Bitcoin\'s when none is given', async () => {
  const sol = fakeNet((url) => (url.includes('after=') ? [] : histPage(104, 103)));
  await download(sol, { product: 'SOL-USD' });
  assert.ok(sol.urls.length > 0 && sol.urls.every((u) => u.startsWith('https://api.exchange.coinbase.com/products/SOL-USD/trades?limit=1000')));
  const plain = fakeNet((url) => (url.includes('after=') ? [] : histPage(104, 103)));
  await download(plain);
  assert.ok(plain.urls.every((u) => u.includes('/products/BTC-USD/trades')));
  assert.equal(coinbaseTradesUrl('XRP-USD'), 'https://api.exchange.coinbase.com/products/XRP-USD/trades?limit=1000');
  assert.equal(bitstampHistoryUrl('dogeusd'), 'https://www.bitstamp.net/api/v2/transactions/dogeusd/?time=hour');
});

// ---------- every coin the exchanges list ----------

// Trimmed copies of the two exchanges' answers (saved 2026-12-16), with the cases that matter.
const CB_PRODUCTS = [
  { id: 'ZRX-USD', base_currency: 'ZRX', quote_currency: 'USD', status: 'online', trading_disabled: false },
  { id: 'SOL-USD', base_currency: 'SOL', quote_currency: 'USD', status: 'online', trading_disabled: false },
  { id: 'BTC-USD', base_currency: 'BTC', quote_currency: 'USD', status: 'online', trading_disabled: false },
  { id: 'BTC-EUR', base_currency: 'BTC', quote_currency: 'EUR', status: 'online', trading_disabled: false },
  { id: 'ETH-USD', base_currency: 'ETH', quote_currency: 'USD', status: 'online', trading_disabled: false },
  { id: 'AERO-USD', base_currency: 'AERO', quote_currency: 'USD', status: 'online', trading_disabled: false },
  { id: 'OLD-USD', base_currency: 'OLD', quote_currency: 'USD', status: 'delisted', trading_disabled: false },
  { id: 'HALT-USD', base_currency: 'HALT', quote_currency: 'USD', status: 'online', trading_disabled: true },
  { id: 'SHIB-USD', base_currency: 'SHIB', quote_currency: 'USD', status: 'online', trading_disabled: false },
];
const CB_CURRENCIES = [
  { id: 'BTC', name: 'Bitcoin' }, { id: 'ETH', name: 'Ethereum' }, { id: 'SOL', name: 'Solana' },
  { id: 'AERO', name: 'Aerodrome Finance' }, { id: 'SHIB', name: 'Shiba Inu' }, { id: 'ZRX', name: '0x Protocol' },
];
const BS_PAIRS = [
  { name: 'BTC/USD', url_symbol: 'btcusd', trading: 'Enabled' }, { name: 'ETH/USD', url_symbol: 'ethusd', trading: 'Enabled' },
  { name: 'SOL/USD', url_symbol: 'solusd', trading: 'Enabled' }, { name: 'SHIB/USD', url_symbol: 'shibusd', trading: 'Disabled' },
  { name: 'ZRX/EUR', url_symbol: 'zrxeur', trading: 'Enabled' },
];

test('the coin list is every coin Coinbase trades against the dollar, Bitcoin first, the well-known next', () => {
  const coins = buildCoins(CB_PRODUCTS, CB_CURRENCIES, BS_PAIRS);
  assert.deepEqual(coins.map((c) => c.id), ['BTC', 'ETH', 'SOL', 'SHIB', 'AERO', 'ZRX']);
  assert.deepEqual(coins[0], { id: 'BTC', name: 'Bitcoin', coinbase: 'BTC-USD', bitstamp: 'btcusd', edges: [0.01, 0.1, 1] });
  assert.equal(coins.find((c) => c.id === 'AERO').name, 'Aerodrome Finance');
});

test('a coin Bitstamp does not trade against the dollar runs on Coinbase alone', () => {
  const coins = buildCoins(CB_PRODUCTS, CB_CURRENCIES, BS_PAIRS);
  const by = (id) => coins.find((c) => c.id === id);
  assert.equal(by('AERO').bitstamp, null);
  assert.equal(by('ZRX').bitstamp, null, 'a euro market on Bitstamp does not count');
  assert.equal(by('SHIB').bitstamp, null, 'a market Bitstamp has switched off does not count');
  assert.equal(by('SOL').bitstamp, 'solusd');
  assert.equal(by('AERO').edges, null, 'its size steps come from its price when it is chosen');
});

test('the list still builds when Bitstamp or the names cannot be read, and is empty without Coinbase', () => {
  const alone = buildCoins(CB_PRODUCTS, null, null, []);
  assert.deepEqual(alone.map((c) => c.id), ['BTC', 'ETH', 'SOL', 'SHIB', 'AERO', 'ZRX']);
  assert.ok(alone.every((c) => c.bitstamp === null));
  // With Bitstamp's list unreadable, what the list in use said about Bitstamp is kept.
  const kept = buildCoins(CB_PRODUCTS, CB_CURRENCIES, null, [{ id: 'AERO', bitstamp: 'aerousd' }]);
  assert.equal(kept.find((c) => c.id === 'AERO').bitstamp, 'aerousd');
  assert.equal(buildCoins(CB_PRODUCTS, null, null).find((c) => c.id === 'SOL').bitstamp, 'solusd', 'the built-in five are the list in use at first');
  assert.equal(alone.find((c) => c.id === 'AERO').name, 'AERO');
  assert.equal(alone[0].name, 'Bitcoin');
  assert.deepEqual(buildCoins(null, CB_CURRENCIES, BS_PAIRS), []);
  assert.equal(coinById('nope', alone).id, 'BTC');
  assert.equal(coinById('AERO', alone).coinbase, 'AERO-USD');
});

test('size steps worked out from price sit near $500, $5,000 and $50,000', () => {
  // The five built-in coins get the steps they have always had, at December 2026 prices.
  assert.deepEqual(stepsForPrice(43354), [0.01, 0.1, 1]);
  assert.deepEqual(stepsForPrice(1346), [0.3, 3, 30]);
  assert.deepEqual(stepsForPrice(54.3), [10, 100, 1000]);
  assert.deepEqual(stepsForPrice(0.7297), [500, 5000, 50000]);
  assert.deepEqual(stepsForPrice(0.04312), [10000, 100000, 1000000]);
  // Other coins: a first step within a factor of about 1.4 of $500.
  for (const price of [0.0000123, 0.0031, 0.12, 6.93, 41.2, 255, 3100, 98000]) {
    const [a, b, c] = stepsForPrice(price);
    assert.ok(a * price > 350 && a * price < 710, price + ' gives a first step worth $' + a * price);
    closeTo(b / a, 10, 'second step'); closeTo(c / a, 100, 'third step');
  }
  assert.equal(stepsForPrice(0), null);
  assert.equal(stepsForPrice(undefined), null);
});

test('searching the coins matches symbols first, then names', () => {
  const coins = buildCoins(CB_PRODUCTS, CB_CURRENCIES, BS_PAIRS);
  const ids = (q, recent) => searchCoins(coins, q, recent).map((c) => c.id);
  assert.deepEqual(ids('s'), ['SOL', 'SHIB']);
  assert.deepEqual(ids('e'), ['ETH', 'AERO']);                 // starts with it, then has it inside
  assert.deepEqual(ids('eth'), ['ETH']);
  assert.deepEqual(ids('  ZR '), ['ZRX']);
  assert.deepEqual(ids('shiba'), ['SHIB']);
  assert.deepEqual(ids('protocol'), ['ZRX']);
  assert.deepEqual(ids('nothing-like-this'), []);
});

test('with nothing typed, the coins chosen lately come first', () => {
  const coins = buildCoins(CB_PRODUCTS, CB_CURRENCIES, BS_PAIRS);
  assert.deepEqual(searchCoins(coins, '', ['ZRX', 'SOL', 'GONE']).map((c) => c.id), ['ZRX', 'SOL', 'BTC', 'ETH', 'SHIB', 'AERO']);
  assert.deepEqual(searchCoins(coins, '').map((c) => c.id), ['BTC', 'ETH', 'SOL', 'SHIB', 'AERO', 'ZRX']);
  assert.deepEqual(rememberCoin(['BTC', 'ETH', 'SOL'], 'SOL'), ['SOL', 'BTC', 'ETH']);
  assert.deepEqual(rememberCoin(['A', 'B', 'C', 'D', 'E'], 'F'), ['F', 'A', 'B', 'C', 'D']);
  assert.deepEqual(rememberCoin(undefined, 'BTC'), ['BTC']);
});
