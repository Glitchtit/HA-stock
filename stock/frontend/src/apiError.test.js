// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { apiErrorText } from './apiError.js';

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
