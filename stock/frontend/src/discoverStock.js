// Pure helpers for the discover queue. discoverAddsStock: should the scraper add 1 to stock when
// it creates the product for a scanned unknown barcode? No React or browser
// APIs, so `npm test` (node's built-in runner) covers it.
import { apiErrorText } from './apiError.js';

// shoppingAdds: shopping-list scans waiting on this barcode;
// extraScans: stock scans that arrived while it was already queued;
// stockScan: a stock-adding scan (Add, Scan shopping, inventory) queued it.
// Only a barcode wanted solely for the shopping list skips the +1.
export function discoverAddsStock({ shoppingAdds = 0, extraScans = 0, stockScan = false } = {}) {
  return stockScan || extraScans > 0 || !(shoppingAdds > 0);
}

// Toast once a discovered product is created and the extra scans queued
// while it was looked up have been posted to stock. addError is the error
// from that post, or undefined when it succeeded.
export function discoverToast({ name, extraCount = 0, addError } = {}) {
  if (addError === undefined) {
    const more = extraCount > 0 ? ` (+${extraCount} more added)` : '';
    return { text: `Discovered: ${name}${more}`, type: 'success' };
  }
  const reason = apiErrorText(addError, '');
  return {
    text: `Discovered ${name}, but the ${extraCount} extra could not be added${reason ? `: ${reason}` : ''}`,
    type: 'error',
  };
}
