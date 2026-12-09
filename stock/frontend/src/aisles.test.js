// Run with `npm test` (node's built-in test runner).
import test from 'node:test';
import assert from 'node:assert/strict';
import { aisleFor, OTHER_AISLE } from './aisles.js';

// The groups HA-storage seeds an empty catalog with (storage/app/enrich.py
// _SEED_GROUPS). Its AI files products only into these, so each must sort
// into the aisle of the same name, not into "Muut".
const SEED_GROUPS = [
  'Hedelmät & vihannekset', 'Leipä & leivonnaiset', 'Maitotuotteet', 'Liha & kala',
  'Eineet', 'Pakaste', 'Kuivamuonat', 'Makeiset & naposteltavat', 'Juomat',
  'Alkoholi', 'Pesuaineet & kodinhoito', 'Hygienia & kosmetiikka', 'Vauva & lemmikki',
];

for (const group of SEED_GROUPS) {
  test(`Storage seed group "${group}" sorts into its own aisle`, () => {
    assert.equal(aisleFor(group).label, group);
  });
}

test('ready meals ("Eineet") sort into aisle 5', () => {
  assert.deepEqual(aisleFor('Eineet'), { idx: 5, label: 'Eineet' });
});

test('an unknown or missing group falls into Muut', () => {
  assert.equal(aisleFor('Jotain muuta'), OTHER_AISLE);
  assert.equal(aisleFor(''), OTHER_AISLE);
  assert.equal(aisleFor(null), OTHER_AISLE);
});
