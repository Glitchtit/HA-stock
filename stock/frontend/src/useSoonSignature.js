// Signature of the "Use soon" list so it refetches only when the stock
// actually changes. applyStockData sets a new array on every 30 s poll even
// when nothing changed; keying the effect on this string avoids that reload.

export function stockSignature(items, today) {
  if (!Array.isArray(items)) return today;
  const parts = items
    .map((item) => `${item.product_id}:${item.amount}:${item.amount_opened ?? 0}`)
    .sort();
  return `${today}#${parts.join('|')}`;
}