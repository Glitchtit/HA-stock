// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The receipt scan posts the whole phone photo as base64 JSON (3-7 MB) to
// /api/storage/receipts/parse. Without client_max_body_size nginx's 1 MB
// default applies and answers 413, so the template must raise the limit.
const NGINX_TEMPLATE = readFileSync(new URL('../../nginx.conf.template', import.meta.url), 'utf8');

test('Stock nginx raises client_max_body_size above nginx\'s 1 MB default', () => {
  const match = NGINX_TEMPLATE.match(/client_max_body_size\s+(\d+)m;/);
  assert.ok(match, 'client_max_body_size <n>m; is missing from stock/nginx.conf.template');
  assert.ok(
    Number(match[1]) >= 10,
    `client_max_body_size must be at least 10m to accept a base64 receipt photo, got ${match[1]}m`,
  );
});