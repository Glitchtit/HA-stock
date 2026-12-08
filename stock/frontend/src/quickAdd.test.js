// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { submitNote } from './quickAdd.js';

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
