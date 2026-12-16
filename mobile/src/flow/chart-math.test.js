import assert from 'node:assert/strict';
import test from 'node:test';

import { barsModel, columnAt, cumModel, frame, priceModel, timeLabels } from './chart-math.js';

const near = (actual, expected, msg) =>
  assert.ok(Math.abs(actual - expected) < 0.01, `${msg || 'value'}: expected ${expected}, got ${actual}`);

// 30 columns, 10 s apart, all quiet unless overridden by index.
const T0 = Date.UTC(2026, 11, 12, 8, 0, 0);
function columns(overrides = {}) {
  let cum = 0;
  return Array.from({ length: 30 }, (_, i) => {
    const o = overrides[i] || {};
    const net = o.net || 0;
    cum = o.cum != null ? o.cum : cum + net;
    return {
      t0: T0 + i * 10000, t1: T0 + (i + 1) * 10000,
      buy: net > 0 ? net : 0, sell: net < 0 ? -net : 0, net, cum,
      price: o.price === undefined ? null : o.price,
    };
  });
}

// A 350-wide chart with a 132-tall plot: the plot runs x 50..338 (9.6 per column), y 8..124.
const F = frame(350, 132);

test('the frame leaves a gutter for axis labels and splits the rest into 30 columns', () => {
  assert.deepEqual([F.x0, F.x1, F.y0, F.y1], [50, 338, 8, 124]);
  near(F.slot, 9.6, 'column width');
  near(F.cx(0), 54.8, 'centre of the first column');
  near(F.cx(29), 333.2, 'centre of the last column');
});

test('a touch maps to the column under it, and stays in range off either edge', () => {
  assert.equal(columnAt(0, F), 0);
  assert.equal(columnAt(54, F), 0);
  assert.equal(columnAt(60, F), 1);
  assert.equal(columnAt(337, F), 29);
  assert.equal(columnAt(1000, F), 29);
});

test('the net flow scale rounds up to a clean number with zero in the middle', () => {
  const m = barsModel(columns({ 3: { net: -33 }, 7: { net: 12 } }), F);
  assert.equal(m.max, 50);
  assert.deepEqual(m.ticks.map((t) => [t.y, t.label]), [[8, '+50'], [66, '0'], [124, '−50']]);
  assert.equal(m.zeroY, 66);
});

test('a bar grows from zero in proportion to its net flow: up for buying, down for selling', () => {
  const m = barsModel(columns({ 0: { net: 25 }, 1: { net: -50 } }), F);
  const [up, down] = m.bars;
  assert.deepEqual([up.i, up.side, down.i, down.side], [0, 'buy', 1, 'sell']);
  near(up.baseY, 66, 'buy bar starts at zero');
  near(up.tipY, 37, 'buy bar tip: half of the 58 px half-height');
  near(down.tipY, 124, 'sell bar reaches the bottom of the scale');
  near(up.w, 7.6, 'bar leaves a 2 px gap in its 9.6 px column');
  near(up.x, 51, 'bar is centred in its column');
});

test('quiet columns draw no bar, and a tiny net still draws a visible one', () => {
  const m = barsModel(columns({ 4: { net: 40 }, 5: { net: 0.001 } }), F);
  assert.deepEqual(m.bars.map((b) => b.i), [4, 5]);
  near(m.bars[1].baseY - m.bars[1].tipY, 1.5, 'minimum bar height');
});

test('the column still filling is marked so it can be drawn lighter', () => {
  const m = barsModel(columns({ 28: { net: 1 }, 29: { net: 1 } }), F);
  assert.deepEqual(m.bars.map((b) => [b.i, b.filling]), [[28, false], [29, true]]);
});

test('with no trades the net flow scale falls back to plus and minus one', () => {
  const m = barsModel(columns(), F);
  assert.equal(m.max, 1);
  assert.equal(m.bars.length, 0);
});

// The running-net and price plots are 110 tall: y runs 8..102.
const G = frame(350, 110);

test('the running net scale always includes zero and steps in clean numbers', () => {
  const m = cumModel(columns({ 2: { net: 3 }, 9: { net: -34 } }), G); // peaks at +3, ends at -31
  assert.deepEqual(m.ticks.map((t) => t.label), ['−40', '−20', '0', '+20']);
  assert.deepEqual(m.ticks.map((t) => t.zero), [false, false, true, false]);
  near(m.zeroY, 39.33, 'zero line');
  near(m.points[0][1], 39.33, 'starts at zero');
  near(m.points[2][1], 39.33 - (3 / 60) * 94, 'rises by 3 on a 60-wide scale');
  near(m.points[29][1], 39.33 + (31 / 60) * 94, 'ends 31 below zero');
  near(m.points[29][0], 333.2, 'last point sits in the last column');
  assert.equal(m.hasData, true);
});

test('with no trades the running net is flagged empty and scaled to plus and minus one', () => {
  const m = cumModel(columns(), G);
  assert.equal(m.hasData, false);
  assert.deepEqual(m.ticks.map((t) => t.label), ['−1', '0', '+1']);
});

test('price ticks are clean numbers inside the padded range', () => {
  const m = priceModel(columns({ 5: { price: 47400 }, 6: { price: 47500 }, 7: { price: 47450 } }), G);
  assert.deepEqual(m.ticks.map((t) => t.label), ['47,400', '47,450', '47,500']);
  // range 47,400..47,500 padded by 8% each side = 47,392..47,508 across y 102..8
  near(m.ticks[0].y, 102 - (8 / 116) * 94, 'y of the 47,400 tick');
  assert.equal(m.hasData, true);
});

test('the price line only has points where there is a price', () => {
  const m = priceModel(columns({ 5: { price: 47400 }, 6: { price: 47500 }, 7: { price: 47450 } }), G);
  assert.deepEqual(m.points.map((p) => p.i), [5, 6, 7]);
  near(m.points[0].x, G.cx(5), 'x of the first point');
  near(m.points[1].y, 102 - (108 / 116) * 94, 'y of the 47,500 point');
});

test('a flat price still gets a scale around it', () => {
  const m = priceModel(columns({ 3: { price: 100 }, 4: { price: 100 } }), G);
  assert.deepEqual(m.ticks.map((t) => t.label), ['99', '100', '101']);
});

test('a coin worth cents gets price ticks with enough decimals to tell them apart', () => {
  const m = priceModel(columns({ 5: { price: 0.0434 }, 6: { price: 0.0437 }, 7: { price: 0.0436 } }), G);
  assert.deepEqual(m.ticks.map((t) => t.label), ['0.0434', '0.0436']);
  // A flat price gets a scale of one percent either side, not of whole dollars.
  const flat = priceModel(columns({ 3: { price: 0.04364 }, 4: { price: 0.04364 } }), G);
  assert.deepEqual(flat.ticks.map((t) => t.label), ['0.0435', '0.0440']);
});

test('with no price yet the price chart is flagged empty', () => {
  const m = priceModel(columns(), G);
  assert.equal(m.hasData, false);
  assert.deepEqual(m.points, []);
});

test('the time axis is labelled at the start, a third, two thirds, and "now"', () => {
  const cols = columns();
  assert.deepEqual(timeLabels(cols, G, true).map((l) => [Math.round(l.x), l.anchor, l.text]), [
    [50, 'start', '08:00:00'], [146, 'middle', '08:01:40'], [242, 'middle', '08:03:20'], [338, 'end', 'now'],
  ]);
  assert.equal(timeLabels(cols, G, false)[1].text, '08:01');
});
