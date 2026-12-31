// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A product swap answer used to replace the whole row, so a tick or pin the
// user set while the request was in flight was lost (WRE-1280).
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

// The body of handleSwapToChild, up to the next `const x = useCallback(`.
function handleSwapToChild(source) {
  const marker = 'const handleSwapToChild = useCallback(';
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, 'App.jsx has no handleSwapToChild');
  const end = source.indexOf('\n  const ', start + marker.length);
  assert.notEqual(end, -1, 'no `const` declaration follows handleSwapToChild');
  return source.slice(start, end);
}

test('handleSwapToChild applies the answer with swapAnswer', () => {
  const body = handleSwapToChild(APP);
  assert.ok(
    body.includes('swapAnswer(prev, item.id, updated)'),
    'handleSwapToChild does not call swapAnswer(prev, item.id, updated)',
  );
});