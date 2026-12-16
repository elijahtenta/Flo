import assert from 'node:assert/strict';
import test from 'node:test';

import FC from './flow-core.js';
import { COINS, SIZES, WINDOWS, buildView, netFlowView, noteLine, sizesFor, statusLine, tapeSubtitle } from './view-model.js';

// Run with TZ=UTC (see the test script) so clock times are the same on every machine.

const T0 = 1800000000000; // 2027-01-15T08:00:00Z, on a 30-second boundary
const NOW = T0 + 25000;
const WIN_15M = WINDOWS[2];
const ALL = SIZES[0];

function venue(key, name, o = {}) {
  return Object.assign({
    key, name, state: 'live', downSince: null, syncing: false, coverFrom: T0 - 3600000, syncReached: null,
    store: new FC.FlowStore(),
  }, o);
}
const pair = (cb = {}, bs = {}) => [venue('coinbase', 'Coinbase', cb), venue('bitstamp', 'Bitstamp', bs)];
const choose = (venues) => FC.chooseVenues(venues, T0 - 870000, NOW);

// ---------- the line at the top that says what is being counted ----------

test('the status names every exchange being counted', () => {
  const venues = pair();
  assert.deepEqual(statusLine(choose(venues), venues), { state: 'live', text: 'Live · Coinbase + Bitstamp' });
});

test('an exchange that does not cover the window is not named', () => {
  const venues = pair({}, { coverFrom: T0 - 60000 });
  assert.deepEqual(statusLine(choose(venues), venues), { state: 'live', text: 'Live · Coinbase' });
});

test('the status says connecting while nothing is live yet', () => {
  const venues = pair({ state: 'connecting', downSince: NOW - 2000, coverFrom: null }, { state: 'offline', downSince: NOW - 2000, coverFrom: null });
  assert.deepEqual(statusLine(choose(venues), venues), { state: 'connecting', text: 'Connecting…' });
});

test('the status says offline when every exchange is down', () => {
  const venues = pair({ state: 'offline', downSince: NOW - 60000 }, { state: 'offline', downSince: NOW - 60000 });
  assert.deepEqual(statusLine(choose(venues), venues), { state: 'offline', text: 'Offline · retrying' });
});

// ---------- the note that appears only when the numbers are missing something ----------

test('there is no note when everything counted covers the window', () => {
  const venues = pair();
  assert.equal(noteLine(choose(venues), venues), null);
});

test('there is no note for a second exchange that is simply not counted yet', () => {
  const venues = pair({}, { coverFrom: T0 - 60000 });
  assert.equal(noteLine(choose(venues), venues), null);
});

test('while history is downloading the note says how far back it is complete', () => {
  const venues = pair({ syncing: true, coverFrom: null, syncReached: Date.UTC(2027, 0, 15, 7, 55, 9) });
  assert.equal(noteLine(choose(venues), venues), 'Loading earlier trades. Complete from 07:55:09 so far.');
});

test('when history could not be loaded the note says where the numbers start', () => {
  const venues = pair({ coverFrom: Date.UTC(2027, 0, 15, 7, 58, 0) }, { state: 'offline', downSince: NOW - 60000 });
  assert.equal(noteLine(choose(venues), venues), 'Trades before 07:58:00 could not be loaded.');
});

test('when everything is down the note says the numbers have stopped', () => {
  const venues = pair({ state: 'offline', downSince: NOW - 60000 }, { state: 'offline', downSince: NOW - 60000 });
  assert.equal(noteLine(choose(venues), venues), 'Offline. The numbers below stop at the last trade received.');
});

test('when the main exchange drops out the note says which one is left', () => {
  const venues = pair({ state: 'offline', downSince: NOW - 60000 }, {});
  assert.equal(noteLine(choose(venues), venues), 'Coinbase is offline, so this shows Bitstamp only.');
});

// ---------- the headline ----------

const totals = (o) => Object.assign({ buy: 0, sell: 0, net: 0, netUsd: 0, buyShare: null, nBuy: 0, nSell: 0 }, o);

test('net buying reads as a plus figure with the dollar gap spelled out', () => {
  const v = netFlowView(totals({ buy: 12.345, sell: 9.876, net: 2.469, netUsd: 117000, buyShare: 12.345 / 22.221 }), WIN_15M, ALL);
  assert.equal(v.title, 'Net flow · last 15 min');
  assert.equal(v.value, '+2.469');
  assert.equal(v.sign, 1);
  assert.equal(v.sub, 'More bought than sold, by about $117K');
  assert.deepEqual(v.split, { buyPct: 56, sellPct: 44, buyLabel: '56%', sellLabel: '44%' });
});

test('net selling reads as a minus figure', () => {
  const v = netFlowView(totals({ buy: 1, sell: 4, net: -3, netUsd: -141000, buyShare: 0.2 }), WIN_15M, ALL);
  assert.equal(v.value, '−3.000');
  assert.equal(v.sign, -1);
  assert.equal(v.sub, 'More sold than bought, by about $141K');
});

test('a side too thin to hold its percentage prints none', () => {
  const v = netFlowView(totals({ buy: 9, sell: 1, net: 8, netUsd: 800, buyShare: 0.9 }), WIN_15M, ALL);
  assert.deepEqual(v.split, { buyPct: 90, sellPct: 10, buyLabel: '90%', sellLabel: '' });
});

test('equal buying and selling is called level', () => {
  const v = netFlowView(totals({ buy: 2, sell: 2, net: 0, netUsd: 0, buyShare: 0.5 }), WIN_15M, ALL);
  assert.equal(v.value, '0.000');
  assert.equal(v.sign, 0);
  assert.equal(v.sub, 'Buying and selling are level.');
});

test('with no trades the headline waits instead of showing zero', () => {
  const v = netFlowView(totals({}), WIN_15M, ALL);
  assert.equal(v.value, '—');
  assert.equal(v.sub, 'Waiting for trades…');
  assert.equal(v.split, null);
});

test('with a size filter the title names it, and an empty window says so', () => {
  const v = netFlowView(totals({}), WIN_15M, SIZES[2]);
  assert.equal(v.title, 'Net flow · last 15 min · trades of 0.1 BTC and up');
  assert.equal(v.sub, 'No trades of this size in the window yet.');
});

test('the trade list says how many it shows out of how many there were', () => {
  assert.equal(tapeSubtitle(50, 3524), 'Latest 50 of 3,524, newest first');
  assert.equal(tapeSubtitle(12, 12), '12 trades, newest first');
  assert.equal(tapeSubtitle(1, 1), '1 trade, newest first');
  assert.equal(tapeSubtitle(0, 0), '');
});

// ---------- everything together ----------

function withTrades(venues) {
  venues[0].store.addPrint({ venue: 'coinbase', ts: T0 + 1000, side: 'buy', size: 2, price: 100, fills: 1 });
  venues[1].store.addPrint({ venue: 'bitstamp', ts: T0 + 2000, side: 'sell', size: 1, price: 100, fills: 1 });
  return venues;
}

test('the view adds up every exchange that covers the window', () => {
  const view = buildView(withTrades(pair()), NOW, WIN_15M, ALL);
  assert.equal(view.cols.length, 30);
  assert.equal(view.sum.buy, 2);
  assert.equal(view.sum.sell, 1);
  assert.equal(view.status.text, 'Live · Coinbase + Bitstamp');
  assert.equal(view.net.value, '+1.000');
  assert.equal(view.net.sub, 'More bought than sold, by about $100');
  assert.deepEqual(view.tape.rows.map((p) => [p.venue, p.size]), [['bitstamp', 1], ['coinbase', 2]]);
  assert.equal(view.tape.subtitle, '2 trades, newest first');
  assert.equal(view.note, null);
});

test('the view leaves out an exchange that does not cover the window, in the totals and in the trade list', () => {
  const view = buildView(withTrades(pair({}, { coverFrom: T0 - 60000 })), NOW, WIN_15M, ALL);
  assert.equal(view.sum.buy, 2);
  assert.equal(view.sum.sell, 0);
  assert.equal(view.status.text, 'Live · Coinbase');
  assert.deepEqual(view.tape.rows.map((p) => p.venue), ['coinbase']);
});

test('the view applies the trade size filter to the totals and the trade list alike', () => {
  const view = buildView(withTrades(pair()), NOW, WIN_15M, SIZES[3]); // 1 BTC and up
  assert.equal(view.sum.buy, 2);
  assert.equal(view.sum.sell, 1);
  const smaller = pair();
  smaller[0].store.addPrint({ venue: 'coinbase', ts: T0 + 1000, side: 'buy', size: 0.5, price: 100, fills: 1 });
  const filtered = buildView(smaller, NOW, WIN_15M, SIZES[3]);
  assert.equal(filtered.sum.buy, 0);
  assert.deepEqual(filtered.tape.rows, []);
  assert.equal(filtered.net.sub, 'No trades of this size in the window yet.');
});

test('the view reports the price and its change across the window', () => {
  const venues = pair();
  venues[0].store.addPrint({ venue: 'coinbase', ts: T0 - 600000, side: 'buy', size: 1, price: 40000, fills: 1 });
  venues[0].store.addPrint({ venue: 'coinbase', ts: T0 + 1000, side: 'buy', size: 1, price: 40100, fills: 1 });
  const view = buildView(venues, NOW, WIN_15M, ALL);
  assert.deepEqual(view.price, { text: '$40,100.00', sign: 1, change: '+0.25% in 15 min' });
});

test('with no price yet the view shows a dash and no change', () => {
  const view = buildView(pair(), NOW, WIN_15M, ALL);
  assert.deepEqual(view.price, { text: '—', sign: 0, change: '' });
});

// ---------- more than one coin ----------

test('Bitcoin is the first coin and its size choices are unchanged', () => {
  assert.equal(COINS[0].id, 'BTC');
  assert.deepEqual(SIZES.map((s) => s.label), ['All', '0.01+', '0.1+', '1+']);
  assert.equal(SIZES[3].long, 'trades of 1 BTC and up');
});

test('each coin offers size choices in its own units', () => {
  const by = (id) => sizesFor(COINS.find((c) => c.id === id));
  assert.deepEqual(by('ETH').map((s) => s.label), ['All', '0.3+', '3+', '30+']);
  assert.deepEqual(by('SOL').map((s) => s.label), ['All', '10+', '100+', '1K+']);
  assert.deepEqual(by('XRP').map((s) => s.label), ['All', '500+', '5K+', '50K+']);
  assert.deepEqual(by('DOGE').map((s) => s.label), ['All', '10K+', '100K+', '1M+']);
  assert.equal(by('DOGE')[3].long, 'trades of 1,000,000 DOGE and up');
  assert.deepEqual(by('ETH').map((s) => s.cls), [0, 1, 2, 3]);
});

test('a view says which coin it is for, and a size filter uses that coin\'s steps', () => {
  const eth = COINS.find((c) => c.id === 'ETH');
  const venues = [venue('coinbase', 'Coinbase', { store: new FC.FlowStore({ edges: eth.edges }) }),
    venue('bitstamp', 'Bitstamp', { store: new FC.FlowStore({ edges: eth.edges }) })];
  venues[0].store.addPrint({ venue: 'coinbase', ts: T0 + 1000, side: 'buy', size: 5, price: 1364, fills: 1 });
  venues[0].store.addPrint({ venue: 'coinbase', ts: T0 + 2000, side: 'sell', size: 40, price: 1363, fills: 1 });
  const all = buildView(venues, NOW, WIN_15M, sizesFor(eth)[0], eth);
  assert.equal(all.coin, 'ETH');
  assert.equal(all.net.value, '−35.00');
  const big = buildView(venues, NOW, WIN_15M, sizesFor(eth)[3], eth); // 30 ETH and up
  assert.equal(big.net.title, 'Net flow · last 15 min · trades of 30 ETH and up');
  assert.equal(big.sum.nBuy, 0);
  assert.equal(big.sum.nSell, 1);
  // Left unnamed, a view is Bitcoin's.
  assert.equal(buildView(pair(), NOW, WIN_15M, ALL).coin, 'BTC');
});

test('a coin only Coinbase trades shows Coinbase alone and says why', () => {
  const aero = { id: 'AERO', name: 'Aerodrome Finance', coinbase: 'AERO-USD', bitstamp: null, edges: FC.stepsForPrice(0.62) };
  const venues = [venue('coinbase', 'Coinbase', { store: new FC.FlowStore({ edges: aero.edges }) })];
  venues[0].store.addPrint({ venue: 'coinbase', ts: T0 + 1000, side: 'buy', size: 1200, price: 0.62, fills: 1 });
  const view = buildView(venues, NOW, WIN_15M, sizesFor(aero)[0], aero);
  assert.deepEqual(view.status, { state: 'live', text: 'Live · Coinbase' });
  assert.equal(view.note, 'Bitstamp does not list AERO, so this is Coinbase only.');
  assert.equal(view.net.value, '+1,200');
  assert.deepEqual(sizesFor(aero).map((s) => s.label), ['All', '1K+', '10K+', '100K+']);
  // A coin on both exchanges gets no such note.
  assert.equal(buildView(pair(), NOW, WIN_15M, ALL).note, null);
});
