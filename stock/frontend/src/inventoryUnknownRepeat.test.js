// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// In inventory mode, scanning a product that is still being looked up used to
// only re-toast: the extra scans were dropped, so three scans of a new product
// added 1 unit instead of 3 (WRE-1120). The inventory scan handler must count
// the repeat scans the way the shopping handler already does.
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

// Both scan handlers start their unknown-product branch with the same `if`,
// so take the last one — the inventory handler.
const START = 'if (!productKnown && scraperAvailable && !storageCheckFailed) {';
const END = '} else if (productKnown && foundProduct) {';

function inventoryUnknownBranch(source) {
  const start = source.lastIndexOf(START);
  assert.notEqual(start, -1, `App.jsx does not contain ${START}`);
  const end = source.indexOf(END, start + START.length);
  assert.notEqual(end, -1, `App.jsx has no ${END} after ${START}`);
  return source.slice(start, end);
}

test('repeat inventory scans of a product still being looked up are counted', () => {
  const branch = inventoryUnknownBranch(APP);
  assert.ok(
    branch.includes('discoverPendingCountsRef.current[barcode]'),
    'the inventory unknown-product branch does not count repeat scans',
  );
  assert.ok(
    branch.includes('Still looking up'),
    'the inventory unknown-product branch does not tell the user how many units will be added',
  );
});