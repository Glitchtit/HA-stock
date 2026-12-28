// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// When the tab becomes visible while a sync is running, handleVisibility calls
// sync().finally(schedule); the running sync's own .finally(schedule) then arms
// a second timer and overwrites timerId, so the loop polls twice forever. The
// background sync's schedule() clears any existing timer before arming a new
// one (WRE-1223).
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

// App.jsx has two `const schedule = () => {`: the Scraper probe one (uses
// `timer`) and the background sync one (uses `timerId`). Only the second is
// of interest here.
function backgroundSyncSchedule(source) {
  const marker = 'const schedule = () => {';
  let index = source.indexOf(marker);
  while (index !== -1) {
    const start = index + marker.length;
    const end = source.indexOf('\n    };', start);
    assert.notEqual(end, -1, `App.jsx has no closing "}; " for the schedule at offset ${index}`);
    const body = source.slice(start, end);
    if (body.includes('timerId = setTimeout')) return body;
    index = source.indexOf(marker, end);
  }
  assert.fail('App.jsx has no `const schedule = () => {` whose body uses timerId = setTimeout');
}

test('the background sync schedule() clears the old timer before arming a new one', () => {
  const body = backgroundSyncSchedule(APP);

  const clearIdx = body.indexOf('clearTimeout(timerId)');
  assert.notEqual(
    clearIdx, -1,
    'the background sync schedule() never calls clearTimeout(timerId)',
  );

  const armIdx = body.indexOf('timerId = setTimeout');
  assert.notEqual(armIdx, -1, 'the background sync schedule() never arms a timer');

  assert.ok(
    clearIdx < armIdx,
    'clearTimeout(timerId) comes after timerId = setTimeout, so the old timer would survive',
  );
});

