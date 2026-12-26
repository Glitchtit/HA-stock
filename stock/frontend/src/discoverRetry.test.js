// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// WRE-1117: when the Scraper answered 409 (busy), the 409 branch cleared
// isDiscoveringRef and kicked off its own retry.  The `finally` then cleared
// the flag again while that retry was still running, so the guard in
// processDiscoverQueue let the next unknown-barcode scan through and the same
// queue head got POSTed to /discover twice — one scan of a new product added
// stock twice.  The retry must run with the lock still held.
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

function sliceFromTo(source, startMarker, endMarker, fromIndex = 0) {
  const start = source.indexOf(startMarker, fromIndex);
  assert.notEqual(start, -1, `App.jsx does not contain ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `App.jsx has no ${endMarker} after ${startMarker}`);
  return source.slice(start, end);
}

test('the 409 branch does not release the lock or retry inline', () => {
  const branch = sliceFromTo(
    APP,
    'if (discoverErr?.response?.status === 409) {',
    '} else {',
  );
  assert.ok(
    !branch.includes('processDiscoverQueue('),
    'the 409 branch calls processDiscoverQueue() itself; the retry belongs after the finally block',
  );
  assert.ok(
    !/\breturn\b/.test(branch),
    'the 409 branch returns, so the retry after the finally block never runs',
  );
  assert.ok(
    !branch.includes('isDiscoveringRef.current = false'),
    'the 409 branch clears isDiscoveringRef before the retry, so a concurrent scan can pass the guard',
  );
});

test('the discover retry runs after the finally block has run', () => {
  const queueFn = sliceFromTo(
    APP,
    'const processDiscoverQueue = useCallback(',
    '}, [',
  );
  const afterFinally = queueFn.slice(queueFn.indexOf('} finally {'));
  assert.ok(
    afterFinally.includes('if (retry) return processDiscoverQueue();'),
    'processDiscoverQueue does not retry after the finally block',
  );
});