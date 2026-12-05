// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverAddsStock } from './discoverStock.js';

test('a barcode scanned only onto the shopping list adds no stock', () => {
  assert.equal(discoverAddsStock({ shoppingAdds: 1 }), false);
  assert.equal(discoverAddsStock({ shoppingAdds: 3, extraScans: 0, stockScan: false }), false);
});

test('a stock scan adds stock as before', () => {
  assert.equal(discoverAddsStock({ stockScan: true }), true);
  assert.equal(discoverAddsStock({}), true);
  assert.equal(discoverAddsStock(), true);
});

test('a shopping-list scan plus a stock scan still adds stock', () => {
  assert.equal(discoverAddsStock({ shoppingAdds: 1, stockScan: true }), true);
  assert.equal(discoverAddsStock({ shoppingAdds: 1, extraScans: 1 }), true);
});
