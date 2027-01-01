import test from 'node:test';
import assert from 'node:assert/strict';
import { storeCoverage } from './storeCoverage.js';

const store = (store_id, available) => ({ store_id, name: `Store ${store_id}`, available });
const products = new Map([
  [1, { id: 1, name: 'Maito', stores: [store('a', true), store('b', true)] }],
  [2, { id: 2, name: 'Kahvi', stores: [store('a', true), store('b', false)] }],
  [3, { id: 3, name: 'Leipä', stores: [store('a', true)] }],
  [4, { id: 4, name: 'Muistilappu', stores: [store('a', true)] }],
  [5, { id: 5, name: 'Suola', stores: [] }],
]);
const row = (product_id, more) => ({ id: product_id, product_id, ...more });

test('counts what each store carries, best store first', () => {
  const { total, stores } = storeCoverage([row(1), row(2), row(3)], products);
  assert.equal(total, 3);
  assert.deepEqual(stores.map((s) => [s.store_id, s.carried]), [['a', 3], ['b', 1]]);
});

test('a product the store has no verdict on is unknown, not missing', () => {
  const b = storeCoverage([row(1), row(2), row(3)], products).stores[1];
  assert.deepEqual(b.missing, ['Kahvi']);
  assert.deepEqual(b.unknown, ['Leipä']);
});

test('done rows, notes and products without store data are left out', () => {
  const { total } = storeCoverage([row(1), row(2, { done: true }), row(4), row(5)], products);
  assert.equal(total, 1);
});

test('an empty list, or only notes, has no stores', () => {
  assert.deepEqual(storeCoverage([], products), { total: 0, stores: [] });
  assert.deepEqual(storeCoverage([row(4)], products), { total: 0, stores: [] });
});
