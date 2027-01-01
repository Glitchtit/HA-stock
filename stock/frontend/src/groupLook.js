// The colour and drawing a product group wears, from its store aisle, so a
// group looks the same on the stock list, the shopping list and on every phone.

import { aisleFor, OTHER_AISLE } from './aisles.js';

const COLORS = ['#a31d5a', '#a93510', '#1c4f9f', '#0a6658'];

// Aisle index → drawing in components/Graphics.jsx.
const PACKS = {
  1: 'apple', 2: 'loaf', 3: 'carton', 4: 'steak', 5: 'tub', 6: 'ice', 7: 'jar',
  8: 'bag', 9: 'can', 10: 'bottle', 11: 'spray', 12: 'tube', 13: 'paw',
};

// Groups narrower than their aisle. "Liha & kala" keeps the steak.
const OWN_PACKS = [
  [/^(?!.*liha).*(kala|äyriäi)/i, 'fish'],
  [/muna/i, 'eggs'],
  [/juusto/i, 'cheese'],
  [/^voi\b|margar/i, 'butter'],
  [/paperi|nenäliin/i, 'roll'],
];

export function groupLook(groupName) {
  const { idx } = aisleFor(groupName);
  if (idx !== OTHER_AISLE.idx) {
    const own = OWN_PACKS.find(([re]) => re.test(groupName));
    return { color: COLORS[idx % 4], pack: own ? own[1] : PACKS[idx] };
  }
  let sum = 0;
  for (const ch of groupName || '') sum += ch.codePointAt(0);
  return { color: COLORS[sum % 4], pack: 'box' };
}

const LOCATION_ICONS = [
  [/freez|pakast/i, 'freezer'],
  [/fridge|refrig|jääkaap|kylm/i, 'fridge'],
  [/pantry|kuiva|ruokakomero|kaappi|cupboard/i, 'pantry'],
];

export function locationIcon(name) {
  return LOCATION_ICONS.find(([re]) => re.test(name || ''))?.[1] ?? 'shelf';
}
