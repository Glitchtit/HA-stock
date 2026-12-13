// Run with `npm test` (Node's built-in runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { scraperProbeDelay } from './scraperProbe.js';

test('keeps probing every 30 s while Scraper is not available', () => {
  assert.equal(scraperProbeDelay(false), 30000);
});

test('stops probing once Scraper is available', () => {
  assert.equal(scraperProbeDelay(true), null);
});
