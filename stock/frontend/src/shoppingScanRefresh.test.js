// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Products scanned onto the shopping list did not appear until the next 30 s
// poll (WRE-1008): the two scan handlers POST and never re-read the list.
// The optimistic quick-add below (~line 4889) already updates state itself,
// so only the scan adds must refresh.
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

const POSTS = 'axios.post(`${API_BASE}/shopping-list`';

// Every POST site, with the index of its enclosing try's `catch` (the end of
// the try block) so a test can require the refresh to sit between them.
function scanPostSites(source) {
  const sites = [];
  for (let i = source.indexOf(POSTS); i !== -1; i = source.indexOf(POSTS, i + 1)) {
    if (source.slice(Math.max(0, i - 20), i).includes('const resp =')) continue;
    sites.push({ start: i, catch: source.indexOf('catch', i) });
  }
  return sites;
}

test('both scan handlers refresh the shopping list after POSTing', () => {
  const sites = scanPostSites(APP);
  assert.equal(
    sites.length,
    2,
    `expected 2 shopping-list POST sites (processDiscoverQueue, ` +
      `handleShoppingListBarcodeScan), found ${sites.length}`,
  );
  sites.forEach((site, n) => {
    const after = APP.slice(site.start, site.catch);
    assert.ok(
      after.includes('refreshShoppingList('),
      `shopping-list POST site ${n + 1} (line ${
        APP.slice(0, site.start).split('\n').length
      }) has no refreshShoppingList() before its catch`,
    );
  });
});