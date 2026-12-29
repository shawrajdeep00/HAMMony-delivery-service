// Run with node checks/rates.mjs from HAMMony. No network or database access.
import assert from 'node:assert/strict';
import test from 'node:test';
import { quotes, explainLimits } from '../dist/rates.js';

const box = (weight, length = 30, width = 20, height = 10) => ({weight, length, width, height});
const offer = (carrier, parcel) => quotes(parcel).find(item => item.carrier === carrier);
const why = (carrier, parcel) => explainLimits(parcel).find(item => item.carrier === carrier)?.reason;
const carriers = parcel => quotes(parcel).map(item => item.carrier).sort();

test('keeps the existing 2 kg parcel valid and sorts by total postage', () => {
  const parcel = Object.freeze(box(2));
  assert.deepEqual(quotes(parcel).map(({carrier, price, maxWeight}) => [carrier, price, maxWeight]), [
    ['DPD', 5.45, 20], ['GLS', 5.49, 40], ['Hermes', 5.79, 25], ['DHL', 6.19, 2]
  ]);
  assert.equal(offer('DHL', parcel).service, 'Paket up to 2 kg');
  for (const {source, url, timingSource} of quotes(parcel)) {
    for (const link of [source, url, timingSource]) assert.equal(new URL(link).protocol, 'https:');
  }
  assert.deepEqual(explainLimits(parcel), []);
});

test('accepts fractional measurements, decimal commas and all box orientations', () => {
  const expected = quotes(box(4.137, 87.6, 34.12, 12.5));
  assert.deepEqual(quotes(box(' 4,137 ', '87,60', '34.12', '12,5')), expected);
  for (const sides of [[87.6, 12.5, 34.12], [34.12, 87.6, 12.5], [34.12, 12.5, 87.6],
    [12.5, 87.6, 34.12], [12.5, 34.12, 87.6]]) {
    assert.deepEqual(quotes(box(4.137, ...sides)), expected);
  }
  assert.deepEqual(quotes(box('.75')), quotes(box(0.75)));
  assert.deepEqual(why('DHL', box(1, 21, 21, 125)), why('DHL', box(1, 125, 21, 21)));
});

test('invalid or incomplete measurements never reveal an offer or a carrier', () => {
  for (const parcel of [null, undefined, {}, ...Object.keys(box(1)).flatMap(key =>
    [undefined, null, '', '  ', 'x', '2kg', '0x10', '1,2.4', true, [3], {}, 0, -0.01, Infinity, NaN]
      .map(value => ({...box(1), [key]: value})))]) {
    assert.deepEqual(quotes(parcel), []);
    assert.deepEqual(explainLimits(parcel), []);
  }
});

test('applies each carrier’s minimum dimensions individually', () => {
  assert.deepEqual(carriers(box(0.5, 15, 11, 1)), ['DHL', 'DPD', 'GLS', 'Hermes']);
  assert.deepEqual(carriers(box(0.5, 15, 10, 1)), ['DPD', 'GLS', 'Hermes']);
  for (const sides of [[14.99, 11, 1], [15, 9.99, 1], [15, 11, 0.99]]) {
    const parcel = box(0.5, ...sides);
    assert.deepEqual(carriers(parcel), ['DPD', 'GLS']);
    assert.match(why('DHL', parcel), /15 × 11 × 1 cm/);
    assert.match(why('Hermes', parcel), /15 × 10 × 1 cm/);
  }
  assert.match(offer('GLS', box(0.1, 12, 9, 3)).details, /label fit/);
});

test('each weight threshold includes the exact limit and excludes one gram over', () => {
  for (const [carrier, kg] of Object.entries({DPD: 20, Hermes: 25, DHL: 31.5, GLS: 40})) {
    assert.equal(offer(carrier, box(kg)).maxWeight, kg);
    assert.equal(offer(carrier, box(kg + 0.001)), undefined);
    assert.ok(why(carrier, box(kg + 0.001)).includes(kg + ' kg'));
  }
  assert.deepEqual(carriers(box(37.4)), ['GLS']);
  assert.deepEqual(carriers(box(40.001)), []);
});

test('GLS, DPD and Hermes select size by longest plus shortest side', () => {
  for (const [carrier, limits, prices] of [
    ['DPD', [35, 50, 70, 90], [5.15, 5.45, 6.95, 10.95, 18.69]],
    ['GLS', [35, 50, 70, 90], [4.59, 5.49, 6.89, 10.99, 25.99]],
    ['Hermes', [37, 50, 80, 120], [5.19, 5.79, 6.99, 10.99]]
  ]) {
    for (const [i, limit] of limits.entries()) {
      assert.equal(offer(carrier, box(4, limit - 10, 20, 10)).price, prices[i]);
      assert.equal(offer(carrier, box(4, limit - 10, 20, 10.001))?.price, prices[i + 1]);
    }
  }
  assert.match(why('Hermes', box(4, 111, 20, 10)), /120 cm/);
});

test('girth, individual side limits and DHL compact tiers are separate checks', () => {
  assert.ok(offer('DPD', box(1, 100, 50, 25)));
  assert.match(why('DPD', box(1, 100, 50, 25.01)), /250 cm/);
  assert.match(why('DPD', box(1, 100.01, 20, 10)), /100 cm/);
  assert.ok(offer('GLS', box(40, 200, 30, 20)));
  assert.match(why('GLS', box(40, 200, 30, 20.01)), /300 cm/);
  for (const sides of [[200.1, 20, 10], [90, 80.1, 10], [62, 61, 60.1]]) {
    assert.match(why('GLS', box(1, ...sides)), /200 × 80 × 60 cm/);
  }
  assert.equal(offer('DHL', box(2, 60, 30, 15)).maxWeight, 2);
  for (const sides of [[60.01, 30, 15], [60, 30.01, 15], [60, 30, 15.01], [120, 60, 30]]) {
    assert.equal(offer('DHL', box(2, ...sides)).maxWeight, 5);
  }
  assert.equal(offer('DHL', box(2, 120, 60, 30.01)).maxWeight, 31.5);
  assert.equal(offer('DHL', box(31.5, 120, 60, 60)).maxWeight, 31.5);
  assert.match(why('DHL', box(1, 120.01, 30, 30)), /120 × 60 × 60 cm/);
  assert.match(why('DHL', box(1, 100, 60.01, 30)), /120 × 60 × 60 cm/);
});

test('DHL tracked products at the German January 2027 tariff change', () => {
  const clock = Date.now;
  const change = Date.parse('2026-12-31T23:00:00Z');
  try {
    for (const revised of [false, true]) {
      Date.now = () => revised ? change : change - 1;
      const prices = revised ? [6.19, 7.69, 11.49, 19.99, 24.99] : [6.19, 7.69, 10.49, 18.99, 23.99];
      for (const [i, kg] of [2, 5, 10, 20, 31.5].entries()) {
        assert.equal(offer('DHL', box(kg)).price, prices[i]);
        assert.equal(offer('DHL', box(kg + 0.001))?.price, prices[i + 1]);
      }
      assert.equal(offer('DHL', box(1, 35, 25, 5)).price, revised ? 4.49 : 6.19);
      assert.equal(offer('DHL', box(1, 35, 25, 5.01)).price, revised ? 5.19 : 6.19);
      assert.equal(offer('DHL', box(1, 60, 30, 15)).maxWeight, revised ? 1 : 2);
      assert.equal(offer('DHL', box(1.001, 35, 25, 5)).maxWeight, 2);
    }
  } finally {
    Date.now = clock;
  }
});

test('oversize and overweight boxes show every failed condition without fallback pricing', () => {
  const parcel = box(41, 220, 100, 71);
  assert.deepEqual(quotes(parcel), []);
  assert.deepEqual(explainLimits(parcel).map(item => item.carrier).sort(), ['DHL', 'DPD', 'GLS', 'Hermes']);
  for (const {reason, source} of explainLimits(parcel)) {
    assert.match(reason, /kg.*cm/);
    assert.equal(new URL(source).protocol, 'https:');
  }
});
