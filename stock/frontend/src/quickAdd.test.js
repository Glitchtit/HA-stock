// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { enterAction, submitNote, topProduct } from './quickAdd.js';

test('a note that was added clears the box', async () => {
  let got;
  assert.equal(await submitNote('milk', async (t) => { got = t; return true; }), true);
  assert.equal(got, 'milk');
});

test('a failed add keeps the typed text', async () => {
  assert.equal(await submitNote('milk', async () => false), false);
  assert.equal(await submitNote('milk', async () => undefined), false);
});

test('a rejected add keeps the typed text', async () => {
  assert.equal(await submitNote('milk', async () => { throw new Error('offline'); }), false);
});

// --- topProduct -------------------------------------------------------------
// Enter in the shopping quick-add box adds the best product match instead of
// waiting for the debounced suggestions (WRE-1186).

const startsWith = (q, name) => (name.startsWith(q) ? 100 : 0);
const NOTE = 'Muistilappu';

test('topProduct returns the product with the highest score', () => {
  const milk = { name: 'maito' };
  const cheese = { name: 'juusto' };
  // "juusto" is the best match for "juus"; milk only partially matches.
  const score = (q, name) => (name.startsWith(q) ? 100 : name === 'maito' ? 55 : 0);
  assert.equal(topProduct('juus', [milk, cheese], score, NOTE), cheese);
});

test('topProduct keeps the earlier product on a tie', () => {
  const first = { name: 'maito', tag: 'first' };
  const second = { name: 'maito', tag: 'second' };
  assert.equal(topProduct('mai', [first, second], startsWith, NOTE), first);
  assert.equal(topProduct('mai', [second, first], startsWith, NOTE), second);
});

test('topProduct skips inactive products', () => {
  const products = [
    { name: 'maito', active: 0 },
    { name: 'maito juusto', active: 1 },
  ];
  assert.equal(topProduct('maito', products, startsWith, NOTE).name, 'maito juusto');
});

test('topProduct skips the note sentinel', () => {
  const products = [{ name: NOTE }, { name: 'maito' }];
  const score = (q, name) => (name === NOTE ? 100 : 60);
  assert.equal(topProduct('maito', products, score, NOTE).name, 'maito');
});

test('topProduct needs a score of at least 50', () => {
  const score = (q, name) => (name.startsWith(q) ? 49 : 0);
  assert.equal(topProduct('maito', [{ name: 'maito' }], score, NOTE), null);
  assert.equal(
    topProduct('maito', [{ name: 'maito' }], (q, name) => (name.startsWith(q) ? 50 : 0), NOTE).name,
    'maito',
  );
});

test('topProduct returns null for empty text', () => {
  assert.equal(topProduct('', [{ name: 'maito' }], startsWith, NOTE), null);
});

test('topProduct returns null when there are no products', () => {
  assert.equal(topProduct('maito', null, startsWith, NOTE), null);
  assert.equal(topProduct('maito', undefined, startsWith, NOTE), null);
  assert.equal(topProduct('maito', [], startsWith, NOTE), null);
});

// --- App.jsx wiring ---------------------------------------------------------
// The quick-add box has no <form>, so the key handler is the only way Enter can
// reach it. Checked as text, the way bootError.test.js reads App.jsx.
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

const quickAddStart = APP.indexOf('function ShoppingQuickAdd(');
assert.notEqual(quickAddStart, -1, 'App.jsx does not contain function ShoppingQuickAdd(');
const QUICK_ADD = APP.slice(quickAddStart);

test('the shopping quick-add input handles Enter', () => {
  assert.ok(
    QUICK_ADD.includes('onKeyDown={handleKeyDown}'),
    'the ShoppingQuickAdd input has no onKeyDown handler',
  );
  assert.ok(
    QUICK_ADD.includes('topProduct('),
    'the ShoppingQuickAdd key handler does not call topProduct',
  );
});

test('with the hardware scanner on, a barcode typed into the box is a scan', () => {
  assert.equal(enterAction('6410405082657', { hardware: true }), 'scan');
  assert.equal(enterAction('00000000', { hardware: true }), 'scan');
  assert.equal(enterAction('6410405082657', { hardware: true, hasProduct: true }), 'scan');
});

test('without the hardware scanner, or for words, Enter adds a product or a note', () => {
  assert.equal(enterAction('6410405082657', { hardware: false }), 'note');
  assert.equal(enterAction('maito', { hardware: true }), 'note');
  assert.equal(enterAction('maito', { hardware: true, hasProduct: true }), 'product');
  assert.equal(enterAction('1234567', { hardware: true }), 'note');
  assert.equal(enterAction('2 maitoa', { hardware: true }), 'note');
});
