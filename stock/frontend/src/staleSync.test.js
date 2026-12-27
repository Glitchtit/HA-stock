// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A mutation that starts AND finishes while the background sync's GETs are in
// flight leaves pendingMutations.current back at 0, so the stale snapshot was
// applied and the tick flipped back for up to 30 s. The sync now compares a
// monotonic mutation counter as well, so any mutation during the fetch skips
// the snapshot (WRE-1148).
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

function sliceFromTo(source, startMarker, endMarker, fromIndex = 0) {
  const start = source.indexOf(startMarker, fromIndex);
  assert.notEqual(start, -1, `App.jsx does not contain ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `App.jsx has no ${endMarker} after ${startMarker}`);
  return source.slice(start, end);
}

test('the background sync records the mutation counter before fetching', () => {
  const sync = sliceFromTo(APP, 'const sync = async () => {', 'const schedule = () => {');
  assert.match(
    sync,
    /mutationSeq\.current/,
    'the background sync never mentions mutationSeq.current',
  );

  const recordIdx = sync.indexOf('const seq = mutationSeq.current;');
  assert.notEqual(recordIdx, -1, 'sync() does not record seq from mutationSeq.current');
  const fetchIdx = sync.indexOf('fetchStockData(');
  assert.ok(
    recordIdx < fetchIdx,
    'sync() records the mutation counter after fetchStockData( instead of before it',
  );

  const applyIdx = sync.indexOf('applyStockData(');
  assert.notEqual(applyIdx, -1, 'sync() does not call applyStockData(');
  const compareIdx = sync.indexOf('mutationSeq.current ===');
  assert.ok(
    compareIdx !== -1,
    'sync() applies the snapshot without comparing mutationSeq.current === seq',
  );
  assert.ok(
    compareIdx < applyIdx,
    'the mutationSeq.current === comparison comes after the applyStockData( call',
  );
});

test('every mutation increment bumps the mutation counter', () => {
  const pending = APP.match(/pendingMutations\.current\+\+/g) ?? [];
  const seq = APP.match(/mutationSeq\.current\+\+/g) ?? [];
  assert.equal(
    seq.length,
    pending.length,
    `expected ${pending.length} mutationSeq.current++ (one per pendingMutations.current++), found ${seq.length}`,
  );
});