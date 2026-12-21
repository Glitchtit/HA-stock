// Run with `npm test` (Node's built-in runner).

import test from 'node:test';
import assert from 'node:assert/strict';
import { stockSignature } from './useSoonSignature.js';

const today = '2026-12-18';
const base = [
  { product_id: 1, amount: 5, amount_opened: 2 },
  { product_id: 2, amount: 3, amount_opened: 0 },
];

test('same content in a new array gives the same signature', () => {
  assert.equal(stockSignature([...base], today), stockSignature(base, today));
});

test('items in a different order give the same signature', () => {
  assert.equal(stockSignature([...base].reverse(), today), stockSignature(base, today));
});

test('signature changes after an amount change', () => {
  const changed = [{ product_id: 1, amount: 6, amount_opened: 2 }, base[1]];
  assert.notEqual(stockSignature(changed, today), stockSignature(base, today));
});

test('signature changes after an amount_opened change', () => {
  const changed = [{ product_id: 1, amount: 5, amount_opened: 3 }, base[1]];
  assert.notEqual(stockSignature(changed, today), stockSignature(base, today));
});

test('signature changes when an item is added or removed', () => {
  assert.notEqual(stockSignature([...base, { product_id: 3, amount: 1 }], today),
    stockSignature(base, today));
  assert.notEqual(stockSignature([base[0]], today), stockSignature(base, today));
});

test('same items on a different day give a different signature', () => {
  assert.notEqual(stockSignature(base, '2026-12-19'), stockSignature(base, today));
});

test('non-array input does not throw', () => {
  assert.equal(stockSignature(undefined, today), `${today}#0`);
  assert.equal(stockSignature(null, today), `${today}#0`);
  assert.equal(stockSignature({ a: 1 }, today), `${today}#0`);
});

test('signature changes when the write counter changes', () => {
  assert.notEqual(stockSignature(base, today, 1), stockSignature(base, today, 0));
});

test('default write counter is 0', () => {
  assert.equal(stockSignature(base, today), stockSignature(base, today, 0));
});