// Pure helper for the receipt scan: which parsed lines go to POST
// /receipts/commit, and with what. No React or browser APIs, so `npm test`
// (node's built-in runner) covers it.

// lines: parsed receipt lines from /receipts/parse ({ price, ... });
// overrides: { [lineIndex]: { ignored, qty, productId, unitId } } from the
// review sheet. A line's price is the total printed on the receipt for that
// line; Storage divides it by the amount and records it as the price paid.
// The parsed lines that get posted, with their parsed index and override.
// receiptCommitLines and receiptCommitOutcome both go through this filter so
// the two cannot drift.
function commitTargets(lines, overrides) {
  return (lines || [])
    .map((line, idx) => ({ line, idx, ov: overrides?.[idx] }))
    .filter(({ ov }) => ov && !ov.ignored && ov.productId);
}

export function receiptCommitLines(lines, overrides) {
  return commitTargets(lines, overrides).map(({ line, ov }) => {
    const typed = Number(String(ov.qty ?? '').trim().replace(',', '.'));
    const parsed = Number(line?.qty);
    const amount = String(ov.qty ?? '').trim() !== '' && Number.isFinite(typed) && typed > 0
      ? typed
      : (Number.isFinite(parsed) && parsed > 0 ? parsed : 1);
    const out = {
      product_id: ov.productId,
      amount,
      unit_id: ov.unitId,
      note: 'receipt',
    };
    const price = Number(line?.price);
    if (line?.price != null && Number.isFinite(price) && price > 0) out.price_paid = price;
    return out;
  });
}

// Storage's commit errors with `Line <n>: ` turned into the receipt text the
// user sees, so the error box names the row instead of a posted-line index.
// errors: the `errors` array in Storage's commit answer; may be undefined/null.
export function receiptCommitErrorText(lines, overrides, errors) {
  if (!errors) return [];
  const posted = commitTargets(lines, overrides);
  return errors.map((err) => {
    const m = /^Line (\d+):\s*(.*)$/s.exec(String(err));
    if (!m || Number(m[1]) >= posted.length) return String(err);
    const { line, idx } = posted[Number(m[1])];
    const raw = (line?.raw_text || '').trim();
    const label = raw || `Row ${idx + 1}`;
    return `${label}: ${m[2]}`;
  });
}

// Which parsed lines failed and which were added, from Storage's commit errors.
// errors: the `errors` array in Storage's commit answer (each string starts
// with `Line <idx>: ` where <idx> is the 0-based index into the posted
// lines array); may be undefined/null.
export function receiptCommitOutcome(lines, overrides, errors) {
  const posted = commitTargets(lines, overrides).map(({ idx }) => idx);
  const failed = [];
  for (const err of errors || []) {
    const m = /^Line (\d+):/.exec(String(err));
    if (!m) continue;
    const postedIdx = Number(m[1]);
    if (postedIdx < posted.length) failed.push(posted[postedIdx]);
  }
  const failedSet = new Set(failed);
  const succeeded = posted.filter((idx) => !failedSet.has(idx));
  return { failed, succeeded };
}
