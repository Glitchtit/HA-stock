// Signature of the "Use soon" list so it refetches only when the stock
// actually changes. applyStockData sets a new array on every 30 s poll even
// when nothing changed; keying the effect on this string avoids that reload.
// The write counter (writes) forces a refetch after a delayed write lands.

export function stockSignature(items, today, writes = 0) {
  if (!Array.isArray(items)) return `${today}#${writes}`;
  const parts = items
    .map((item) => `${item.product_id}:${item.amount}:${item.amount_opened ?? 0}`)
    .sort();
  return `${today}#${writes}#${parts.join('|')}`;
}