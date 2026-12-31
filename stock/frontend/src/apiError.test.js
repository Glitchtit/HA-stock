// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apiErrorText, consumeScanErrorText } from './apiError.js';

test('a FastAPI detail string is shown as the reason', () => {
  const err = { response: { data: { detail: 'No stock available for product 12' } } };
  assert.equal(apiErrorText(err, 'Failed.'), 'No stock available for product 12');
});

test('a 422 detail array is not fit for a toast, so the fallback stays', () => {
  const err = { response: { data: { detail: [{ msg: 'field required' }] } } };
  assert.equal(apiErrorText(err, 'Failed.'), 'Failed.');
});

test('a network error with no response falls back', () => {
  assert.equal(apiErrorText(new Error('Network Error'), 'Failed.'), 'Failed.');
});

test('the old Grocy detail_message field is ignored', () => {
  const err = { response: { data: { detail_message: 'old grocy text' } } };
  assert.equal(apiErrorText(err, 'Failed.'), 'Failed.');
});

// ---- consumeScanErrorText (WRE-1263) ---------------------------------------

const noStockErr = {
  response: { status: 400, data: { detail: 'No stock available for product 7' } },
};

test('a consume 400 names the product instead of showing Storage\'s id', () => {
  assert.equal(
    consumeScanErrorText(noStockErr, { id: 7, name: 'Pirkka kevytmaito 1l' }),
    'Pirkka kevytmaito 1l: none in stock',
  );
});

test('a consume 400 with no product name still says something readable', () => {
  assert.equal(consumeScanErrorText(noStockErr, { id: 7 }), 'This product: none in stock');
});

test('a consume 500 keeps Storage\'s detail', () => {
  const err = { response: { status: 500, data: { detail: 'Storage exploded' } } };
  assert.equal(consumeScanErrorText(err, { id: 7, name: 'Pirkka kevytmaito 1l' }), 'Storage exploded');
});

test('a consume network error falls back', () => {
  assert.equal(consumeScanErrorText(new Error('Network Error'), { id: 7 }), 'Failed to consume.');
});

test('the consume scanner uses consumeScanErrorText and un-counts a failed scan', () => {
  const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');
  assert.ok(
    app.includes('consumeScanErrorText(err, foundProduct)'),
    'App.jsx does not pass the found product to consumeScanErrorText',
  );
  assert.ok(
    app.includes('ok === false'),
    'App.jsx never takes back the scan count when the handler reports failure',
  );
});

// ---- a caller-supplied fallback (WRE-1312) ---------------------------------

test('a caller-supplied fallback wins over the consume default', () => {
  assert.equal(
    consumeScanErrorText(new Error('Network Error'), { name: 'Milk' }, 'Failed to mark as spoiled.'),
    'Failed to mark as spoiled.',
  );
});

test('a consume 400 still names the product when a fallback is given', () => {
  assert.equal(
    consumeScanErrorText(noStockErr, { name: 'Milk' }, 'Failed to mark as spoiled.'),
    'Milk: none in stock',
  );
});

test('the consume handlers name the product in their own toasts', () => {
  const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');
  for (const fallback of [
    'Failed to consume item. Please try again.',
    'Failed to consume item.',
    'Failed to consume items.',
    'Failed to mark as spoiled.',
  ]) {
    assert.ok(
      app.includes(`consumeScanErrorText(err, { name: productName }, '${fallback}')`),
      `App.jsx does not name the product for the ${fallback} toast`,
    );
  }
  assert.ok(
    !app.includes("apiErrorText(err, 'Failed to consume"),
    'App.jsx still has a bare apiErrorText consume toast',
  );
  assert.ok(
    !app.includes("apiErrorText(err, 'Failed to mark as spoiled"),
    'App.jsx still has a bare apiErrorText spoil toast',
  );
});
