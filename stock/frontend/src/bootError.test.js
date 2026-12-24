// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// If the very first data load fails once, the "Connection Error" screen used to
// stay up forever, even though the background sync loaded the data behind it.
// The sync must clear the error, and the error screen must offer a Retry
// button (WRE-1025 / WRE-1007).
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

function sliceFromTo(source, startMarker, endMarker, fromIndex = 0) {
  const start = source.indexOf(startMarker, fromIndex);
  assert.notEqual(start, -1, `App.jsx does not contain ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `App.jsx has no ${endMarker} after ${startMarker}`);
  return source.slice(start, end);
}

test('the background sync clears the startup error on success', () => {
  const sync = sliceFromTo(APP, 'const sync = async () => {', 'const schedule = () => {');
  assert.ok(
    sync.includes('setError(null)'),
    'the background sync does not call setError(null) on success',
  );
});

test('the Connection Error screen has a Retry button', () => {
  const screen = sliceFromTo(APP, 'if (error) {', '\n  }\n');
  assert.ok(
    screen.includes('window.location.reload()'),
    'the Connection Error screen does not reload the page',
  );
  assert.ok(screen.includes('Retry'), 'the Connection Error screen has no Retry button');
});