// Decides whether the quick-add box may be cleared after a note was submitted.
// `add` resolves to true when the note reached the shopping list; on false or
// a rejection the typed text must stay in the box so it is not lost.
export async function submitNote(text, add) {
  try {
    return (await add(text)) === true;
  } catch {
    return false;
  }
}

// Best product match for `text`: the product with the highest `score(text,
// p.name)` among `products`, or null when nothing matches well enough. Inactive
// products and the note sentinel (`noteName`) are skipped, and a score below 50
// is not a match at all. On a tie the earlier product wins.
export function topProduct(text, products, score, noteName) {
  if (!text) return null;
  let best = null;
  let bestScore = -1;
  for (const p of products || []) {
    if (p.active === 0) continue;
    if (p.name === noteName) continue;
    const value = score(text, p.name);
    if (value >= 50 && value > bestScore) {
      best = p;
      bestScore = value;
    }
  }
  return best;
}

// What Enter in the quick-add box does with `text`. With the hardware scanner
// on, a barcode the scanner typed into the focused box (8-14 digits, which
// covers EAN-8/13, UPC and the 8-digit control tags) is a scan: 'scan'.
// Otherwise the best product match is added ('product') or, without one, the
// text becomes a note ('note'). `hasProduct` says whether a match exists.
export function enterAction(text, { hardware = false, hasProduct = false } = {}) {
  if (hardware && /^\d{8,14}$/.test(text)) return 'scan';
  return hasProduct ? 'product' : 'note';
}
