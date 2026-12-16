import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clock, fmtAxis, fmtAmount, fmtCount, fmtPrice, fmtPriceBare, fmtSignedAmount, fmtSize, fmtUsd, niceCeil, signOf, fmtStep,
} from './format.js';

// Run with TZ=UTC (see the test script) so clock times are the same on every machine.

test('BTC amounts get fewer decimals as they get larger, and never a sign', () => {
  assert.equal(fmtAmount(2.4691), '2.469');
  assert.equal(fmtAmount(12.344), '12.34');
  assert.equal(fmtAmount(123.46), '123.5');
  assert.equal(fmtAmount(1234.6), '1,235');
  assert.equal(fmtAmount(-0.5), '0.500');
});

test('a signed BTC amount takes its sign from the rounded figure', () => {
  assert.equal(fmtSignedAmount(0.0006), '+0.001');
  assert.equal(fmtSignedAmount(-2.5), '−2.500');
  assert.equal(fmtSignedAmount(0.0002), '0.000');
  assert.equal(fmtSignedAmount(-0.0004), '0.000');
  assert.equal(fmtSignedAmount(0), '0.000');
});

test('signOf is zero for amounts that round to zero', () => {
  assert.equal(signOf(0.0002), 0);
  assert.equal(signOf(-0.0004), 0);
  assert.equal(signOf(-0.0006), -1);
  assert.equal(signOf(3), 1);
});

test('dollar amounts are shortened to K, M and B and carry no sign', () => {
  assert.equal(fmtUsd(532.4), '$532');
  assert.equal(fmtUsd(1234), '$1.2K');
  assert.equal(fmtUsd(117000), '$117K');
  assert.equal(fmtUsd(1260000), '$1.3M');
  assert.equal(fmtUsd(2500000000), '$2.5B');
  assert.equal(fmtUsd(-117000), '$117K');
});

test('prices always show cents', () => {
  assert.equal(fmtPrice(47462.25), '$47,462.25');
  assert.equal(fmtPriceBare(47462.2), '47,462.20');
});

test('trade sizes show four decimals, two for very large, and a floor for dust', () => {
  assert.equal(fmtSize(0.4321), '0.4321');
  assert.equal(fmtSize(123.456), '123.46');
  assert.equal(fmtSize(0.00005), '<0.0001');
});

test('counts are grouped by thousands and pluralised', () => {
  assert.equal(fmtCount(1, 'trade'), '1 trade');
  assert.equal(fmtCount(2513, 'trade'), '2,513 trades');
  assert.equal(fmtCount(0, 'trade'), '0 trades');
});

test('axis labels are signed, trimmed of float noise, and zero is bare', () => {
  assert.equal(fmtAxis(50), '+50');
  assert.equal(fmtAxis(-0.5), '−0.5');
  assert.equal(fmtAxis(0.1 + 0.2), '+0.3');
  assert.equal(fmtAxis(1500), '+1,500');
  assert.equal(fmtAxis(0), '0');
});

test('niceCeil rounds up to 1, 2 or 5 times a power of ten', () => {
  assert.equal(niceCeil(33), 50);
  assert.equal(niceCeil(1), 1);
  assert.equal(niceCeil(1.2), 2);
  assert.equal(niceCeil(2.1), 5);
  assert.equal(niceCeil(6), 10);
  assert.ok(Math.abs(niceCeil(0.07) - 0.1) < 1e-12);
  assert.equal(niceCeil(0), 0);
});

test('clock shows local time, with seconds only when asked', () => {
  const t = Date.UTC(2026, 11, 12, 8, 5, 9);
  assert.equal(clock(t, false), '08:05');
  assert.equal(clock(t, true), '08:05:09');
});

test('prices under a dollar show enough decimals to see a move', () => {
  assert.equal(fmtPrice(43616.6), '$43,616.60');
  assert.equal(fmtPrice(54.91), '$54.91');
  assert.equal(fmtPrice(0.7297), '$0.7297');
  assert.equal(fmtPriceBare(0.04364), '0.04364');
});

test('trade size steps are written short', () => {
  assert.deepEqual([0.01, 0.3, 30, 500, 5000, 50000, 100000, 1000000].map(fmtStep), ['0.01', '0.3', '30', '500', '5K', '50K', '100K', '1M']);
});

test('prices below a cent keep three figures, and very large size steps are written short', () => {
  assert.equal(fmtPriceBare(0.0000123), '0.0000123');
  assert.equal(fmtPriceBare(0.00312), '0.00312');
  assert.equal(fmtStep(50000000), '50M');
  assert.equal(fmtStep(5000000000), '5B');
});
