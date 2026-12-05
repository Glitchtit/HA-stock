// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverAddsStock, discoverToast } from './discoverStock.js';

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

test('the extra scans are reported as added only when the add succeeded', () => {
  assert.deepEqual(discoverToast({ name: 'Milk', extraCount: 2 }), {
    text: 'Discovered: Milk (+2 more added)',
    type: 'success',
  });
  assert.deepEqual(discoverToast({ name: 'Milk', extraCount: 2, addError: new Error('Network Error') }), {
    text: 'Discovered Milk, but the 2 extra could not be added',
    type: 'error',
  });
});

test('a failed add shows Storage\'s reason when it gives one', () => {
  const addError = { response: { data: { detail: 'Product not found' } } };
  assert.deepEqual(discoverToast({ name: 'Milk', extraCount: 3, addError }), {
    text: 'Discovered Milk, but the 3 extra could not be added: Product not found',
    type: 'error',
  });
});
