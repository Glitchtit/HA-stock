import test from 'node:test';
import assert from 'node:assert/strict';
import { groupLook, locationIcon } from './groupLook.js';

test('a known group gets the drawing of its aisle', () => {
  assert.equal(groupLook('Energiajuomat').pack, 'can');
  assert.equal(groupLook('Maitotuotteet').pack, 'carton');
  assert.equal(groupLook('Hedelmät & vihannekset').pack, 'apple');
  assert.equal(groupLook('Vihannekset').pack, 'apple');
});

test('a group narrower than its aisle gets its own drawing', () => {
  for (const [name, pack] of [
    ['Kala', 'fish'], ['Liha & kala', 'steak'], ['Munat', 'eggs'], ['Juusto', 'cheese'], ['Voi', 'butter'],
    ['WC-paperi', 'roll'], ['Nenäliina', 'roll'], ['Maitotuotteet', 'carton'], ['Hygienia', 'tube'], ['Kasvisjuomat', 'carton'],
  ]) assert.equal(groupLook(name).pack, pack, name);
});

test('neighbouring aisles on the shopping list differ in colour', () => {
  const labels = ['Hedelmät', 'Leipä', 'Maitotuotteet', 'Liha', 'Eineet', 'Pakaste', 'Kuivamuonat', 'Makeiset', 'Juomat', 'Alkoholi', 'Pesuaineet', 'Hygienia', 'Lemmikki'];
  const colors = labels.map((l) => groupLook(l).color);
  for (let i = 1; i < colors.length; i += 1) assert.notEqual(colors[i], colors[i - 1], labels[i]);
});

test('an unknown or missing group still gets a stable look', () => {
  assert.deepEqual(groupLook('Xyzzy'), groupLook('Xyzzy'));
  assert.equal(groupLook('Xyzzy').pack, 'box');
  assert.ok(groupLook(undefined).color);
});

test('locations get a drawing by name, in Finnish or English', () => {
  assert.equal(locationIcon('Fridge'), 'fridge');
  assert.equal(locationIcon('Jääkaappi'), 'fridge');
  assert.equal(locationIcon('Pakastin'), 'freezer');
  assert.equal(locationIcon('Kuivakaappi'), 'pantry');
  assert.equal(locationIcon('Garage'), 'shelf');
});
