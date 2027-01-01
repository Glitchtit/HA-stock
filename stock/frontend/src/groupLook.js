// The colour and drawing a product group wears, from its store aisle, so a
// group looks the same on the stock list, the shopping list and on every phone.

import { aisleFor, OTHER_AISLE } from './aisles.js';

const COLORS = ['#a31d5a', '#a93510', '#1c4f9f', '#0a6658'];

// Aisle index → drawing in components/Graphics.jsx.
const PACKS = {
  1: 'apple', 2: 'loaf', 3: 'carton', 4: 'steak', 5: 'tub', 6: 'ice', 7: 'jar',
  8: 'bag', 9: 'can', 10: 'bottle', 11: 'spray', 12: 'tube', 13: 'paw',
};

export function groupLook(groupName) {
  // The aisle list only knows "vihannes", and HA-print mirrors that list.
  const idx = /vihannek/i.test(groupName || '') ? 1 : aisleFor(groupName).idx;
  if (idx !== OTHER_AISLE.idx) return { color: COLORS[idx % 4], pack: PACKS[idx] };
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
