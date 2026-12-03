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
    const out = {
      product_id: ov.productId,
      amount: Number(ov.qty) || 1,
      unit_id: ov.unitId,
      note: 'receipt',
    };
    const price = Number(line?.price);
    if (line?.price != null && Number.isFinite(price) && price > 0) out.price_paid = price;
    return out;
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
