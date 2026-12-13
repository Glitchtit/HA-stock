// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Scraper's optimize job was removed in Scraper 1.21.15; its ingress server
// answers 404 for /optimize, so Stock must not call it (WRE-739).
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

test('Stock does not call the removed Scraper /optimize endpoint', () => {
  assert.ok(!APP.includes('${SCRAPER_API}/optimize'), 'App.jsx still posts to ${SCRAPER_API}/optimize');
});
