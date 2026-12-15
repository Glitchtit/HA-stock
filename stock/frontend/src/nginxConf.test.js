// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The receipt scan posts the whole phone photo as base64 JSON (3-7 MB) to
// /api/storage/receipts/parse. Without client_max_body_size nginx's 1 MB
// default applies and answers 413, so the template must raise the limit.
const NGINX_TEMPLATE = readFileSync(new URL('../../nginx.conf.template', import.meta.url), 'utf8');

test('Stock nginx raises client_max_body_size above nginx\'s 1 MB default', () => {
  const match = NGINX_TEMPLATE.match(/client_max_body_size\s+(\d+)m;/);
  assert.ok(match, 'client_max_body_size <n>m; is missing from stock/nginx.conf.template');
  assert.ok(
    Number(match[1]) >= 10,
    `client_max_body_size must be at least 10m to accept a base64 receipt photo, got ${match[1]}m`,
  );
});

// Parse the `map ... $is_routine { ... }` block out of the template so the
// tests below exercise the real nginx config, not a copy of it.
function parseRoutineMap(template) {
  const mapMatch = template.match(/map\s+([^\s{]+)\s+\$is_routine\s*\{([\s\S]*?)\}/);
  assert.ok(mapMatch, 'map ... $is_routine { ... } block is missing from stock/nginx.conf.template');
  const rules = [];
  for (const line of mapMatch[2].split('\n')) {
    if (!line.trim() || /^\s*default\s+0;\s*$/.test(line)) continue;
    const ruleMatch = line.match(/^\s*~(.+?)\s+1;\s*$/);
    assert.ok(ruleMatch, `unparseable $is_routine rule line: ${line.trim()}`);
    rules.push(new RegExp(ruleMatch[1]));
  }
  assert.ok(rules.length > 0, 'no ~<regex> 1; rules found in the $is_routine map');
  return { keyExpr: mapMatch[1], rules };
}

test('$is_routine is keyed on method and URI', () => {
  const { keyExpr } = parseRoutineMap(NGINX_TEMPLATE);
  assert.equal(
    keyExpr,
    '"$request_method:$request_uri"',
    `$is_routine must key on "$request_method:$request_uri" so POSTs are not hidden as GET polling, got ${keyExpr}`,
  );
});

test('stock changes (adds, consumes, opens, scans) are always logged', () => {
  const { rules } = parseRoutineMap(NGINX_TEMPLATE);
  const logged = [
    'POST:/api/storage/stock/consume',
    'POST:/api/storage/stock/add',
    'POST:/api/storage/stock/open',
    'POST:/api/storage/stock/correct-purchase',
    'GET:/api/storage/stock/entries',
  ];
  for (const key of logged) {
    assert.ok(
      rules.every((rule) => !rule.test(key)),
      `${key} should be logged (no $is_routine rule matches it)`,
    );
  }
});

test('the 30-second GET polling and static assets are hidden as routine', () => {
  const { rules } = parseRoutineMap(NGINX_TEMPLATE);
  const routine = [
    'GET:/api/storage/stock',
    'GET:/api/storage/product-groups',
    'GET:/api/storage/locations',
    'GET:/api/storage/products',
    'GET:/api/storage/shopping-list',
    'GET:/assets/index-abc.js',
    'GET:/assets/index.css?v=1',
  ];
  for (const key of routine) {
    assert.ok(
      rules.some((rule) => rule.test(key)),
      `${key} should be routine (some $is_routine rule matches it)`,
    );
  }
});

test('the Scraper config poll is hidden as routine, but a POST to it is logged', () => {
  const { rules } = parseRoutineMap(NGINX_TEMPLATE);
  assert.ok(
    rules.some((rule) => rule.test('GET:/api/scraper/config')),
    'GET:/api/scraper/config should be routine (some $is_routine rule matches it)',
  );
  assert.ok(
    rules.every((rule) => !rule.test('POST:/api/scraper/config')),
    'POST:/api/scraper/config should be logged (no $is_routine rule matches it)',
  );
});

// When Storage is not found at start-up, the run script points STORAGE_URL at
// a fallback. If that fallback is Stock's own nginx, /api/storage/health is
// answered by `location /` with index.html and 200, so the app skips
// 'Waiting for Storage', reads empty lists and overwrites its offline copy.
// The fallback must be a dead port so nginx answers 502 instead.
const RUN_SCRIPT = readFileSync(
  new URL('../../rootfs/etc/s6-overlay/s6-rc.d/stock/run', import.meta.url),
  'utf8',
);

test('Storage fallback URL is not a port Stock\'s own nginx listens on', () => {
  const fallbackMatch = RUN_SCRIPT.match(/^_STORAGE_FALLBACK="([^"]+)"$/m);
  assert.ok(fallbackMatch, '_STORAGE_FALLBACK="..." is missing from the stock run script');
  const fallback = new URL(fallbackMatch[1]);
  const ownPorts = [...NGINX_TEMPLATE.matchAll(/listen\s+(\d+);/g)].map((m) => m[1]);
  assert.ok(ownPorts.length > 0, 'no listen <port>; found in stock/nginx.conf.template');
  const local = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(fallback.hostname);
  assert.ok(
    !(local && ownPorts.includes(fallback.port)),
    `_STORAGE_FALLBACK ${fallbackMatch[1]} is Stock's own nginx (listen ${ownPorts.join(', ')})`,
  );
});
