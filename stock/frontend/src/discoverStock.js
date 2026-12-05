// Pure helper for the discover queue: should the scraper add 1 to stock when
// it creates the product for a scanned unknown barcode? No React or browser
// APIs, so `npm test` (node's built-in runner) covers it.

// shoppingAdds: shopping-list scans waiting on this barcode;
// extraScans: stock scans that arrived while it was already queued;
// stockScan: a stock-adding scan (Add, Scan shopping, inventory) queued it.
// Only a barcode wanted solely for the shopping list skips the +1.
export function discoverAddsStock({ shoppingAdds = 0, extraScans = 0, stockScan = false } = {}) {
  return stockScan || extraScans > 0 || !(shoppingAdds > 0);
}
