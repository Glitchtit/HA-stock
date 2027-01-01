// Which store carries how much of the open shopping list. Pure, so `npm test`
// covers it. Counted rows: not done, not notes, and with availability data.

import { shownProduct } from './shoppingHints.js';

const NOTE_SENTINEL_NAME = 'Muistilappu';

// → { total, stores: [{ store_id, name, carried, missing, unknown }] }, best
// store first. `missing` and `unknown` are product names; a store with no
// verdict on a product is unknown there, never missing it.
export function storeCoverage(list, productById) {
  const counted = (list || [])
    .filter((item) => !item.done)
    .map((item) => shownProduct(item, productById))
    .filter((p) => p && p.name !== NOTE_SENTINEL_NAME && p.stores?.length > 0);

  const names = new Map();
  for (const p of counted) for (const s of p.stores) names.set(s.store_id, s.name);

  const stores = [...names].map(([store_id, name]) => {
    const row = { store_id, name, carried: 0, missing: [], unknown: [] };
    for (const p of counted) {
      const verdict = p.stores.find((s) => s.store_id === store_id);
      if (!verdict) row.unknown.push(p.name);
      else if (verdict.available) row.carried += 1;
      else row.missing.push(p.name);
    }
    return row;
  });
  stores.sort((a, b) => b.carried - a.carried
    || a.missing.length - b.missing.length || a.name.localeCompare(b.name));
  return { total: counted.length, stores };
}
