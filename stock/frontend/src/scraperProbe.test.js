// Run with `npm test` (Node's built-in runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { scraperProbeDelay } from './scraperProbe.js';

test('the wait doubles after each failed probe, up to 10 minutes', () => {
  const expected = [30000, 60000, 120000, 240000, 480000, 600000, 600000];
  expected.forEach((ms, attempt) => {
    assert.equal(scraperProbeDelay(false, attempt), ms, `attempt ${attempt}`);
  });
});

test('probes again after 30 s when no attempt is given', () => {
  assert.equal(scraperProbeDelay(false), 30000);
});

test('stops probing once Scraper is available', () => {
  assert.equal(scraperProbeDelay(true, 3), null);
});
