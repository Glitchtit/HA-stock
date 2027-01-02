// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The shopping suggestions effect only depended on [shoppingVisible], and
// shoppingVisible is `showShoppingList || docked`. On a wide screen the list is
// always docked, so shoppingVisible never changed and /history,
// /shopping-list/proposal, /shopping-list/cadence-suggestions and /bundles were
// fetched once. The effect now also depends on suggestionsKey (bumped by
// goTo('shopping') and by visibilitychange) and on useSoonKey (stock writes and
// the date) (WRE-1381).
const APP = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');

// The effect that fetches the shopping suggestions is the one whose body GETs
// /shopping-list/proposal. Return the slice of source from its `useEffect(` up
// to and including its dependency array.
function suggestionsEffect(source) {
  const marker = '${API_BASE}/shopping-list/proposal';
  const getIdx = source.indexOf(marker);
  assert.notEqual(getIdx, -1, 'App.jsx never GETs /shopping-list/proposal');

  const start = source.lastIndexOf('useEffect(', getIdx);
  assert.notEqual(start, -1, 'the /shopping-list/proposal GET is not inside a useEffect');

  const depsIdx = source.indexOf('}, [', getIdx);
  assert.notEqual(depsIdx, -1, 'the suggestions effect has no dependency array');
  const end = source.indexOf(']);', depsIdx);
  assert.notEqual(end, -1, 'the suggestions effect dependency array is never closed');

  return source.slice(start, end + 3);
}

function depsOf(effectSource) {
  const depsIdx = effectSource.lastIndexOf('}, [');
  return effectSource
    .slice(depsIdx + 4, effectSource.lastIndexOf(']'))
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
}

test('the shopping suggestions effect reloads on suggestionsKey and useSoonKey', () => {
  const effect = suggestionsEffect(APP);
  const deps = depsOf(effect);

  assert.ok(
    deps.includes('suggestionsKey'),
    `deps are [${deps.join(', ')}] — suggestionsKey is missing, so a docked list `
    + 'never refetches its suggestions',
  );
  assert.ok(
    deps.includes('useSoonKey'),
    `deps are [${deps.join(', ')}] — useSoonKey is missing, so a stock write does `
    + 'not refetch the suggestions',
  );
  assert.ok(
    deps.includes('shoppingVisible'),
    `deps are [${deps.join(', ')}] — shoppingVisible is missing`,
  );
});

test('a visibilitychange listener bumps suggestionsKey', () => {
  // The handler is declared before it is added to `document`, so look for both
  // names inside the same short region instead of assuming an order.
  const marker = "addEventListener('visibilitychange'";
  let index = APP.indexOf(marker);
  let found = false;
  while (index !== -1) {
    const window = APP.slice(Math.max(0, index - 400), index + 400);
    if (window.includes('setSuggestionsKey')) {
      found = true;
      break;
    }
    index = APP.indexOf(marker, index + 1);
  }
  assert.ok(found, 'no visibilitychange listener bumps setSuggestionsKey');
});

test('goTo bumps suggestionsKey when navigating to shopping', () => {
  const goToIdx = APP.indexOf('const goTo = (next) => {');
  assert.notEqual(goToIdx, -1, 'App.jsx has no `const goTo = (next) => {`');
  const end = APP.indexOf('\n  };', goToIdx);
  assert.notEqual(end, -1, 'goTo is never closed');
  const body = APP.slice(goToIdx, end);

  assert.match(
    body,
    /next === 'shopping'[\s\S]*setSuggestionsKey/,
    `goTo does not bump setSuggestionsKey for 'shopping':\n${body}`,
  );
});

test('no timer/interval was added next to the suggestions effect', () => {
  const effect = suggestionsEffect(APP);
  assert.ok(
    !effect.includes('setInterval'),
    'the suggestions effect uses setInterval instead of dep-driven reloads',
  );
});