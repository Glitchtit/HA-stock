import { useState } from 'react';
import axios from 'axios';
import { Sheet } from './Sheet.jsx';

// ---------------------------------------------------------------------------
// Shopping Reconcile Modal
//
// Shown at the end of a shopping scan session when the AI proposes that some
// item bought this trip is a variation (different brand / pack size, same
// product type) of something still on the list — e.g. you listed one Gouda but
// bought another brand, or any Béarnaise for a listed Béarnaise.
//
// Each proposal is "List item ← Bought item", pre-checked. Confirming POSTs the
// checked matches to /shopping-list/reconcile/apply, which decrements those
// list rows. Skipping applies nothing. Either way onDone() runs so the caller
// can refresh the list and continue into the attribution flow.
// ---------------------------------------------------------------------------

export default function ShoppingReconcileModal({ apiBase, proposals, onDone, onToast }) {
  // Default every proposal checked, keyed by shopping_row_id.
  const [checked, setChecked] = useState(() =>
    new Set(proposals.map((p) => p.shopping_row_id)),
  );
  const [submitting, setSubmitting] = useState(false);

  const toggle = (rowId) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const confirm = async () => {
    const matches = proposals.filter((p) => checked.has(p.shopping_row_id));
    if (matches.length === 0) {
      onDone?.();
      return;
    }
    setSubmitting(true);
    try {
      const resp = await axios.post(`${apiBase}/shopping-list/reconcile/apply`, { matches });
      const n = resp.data?.applied?.length ?? matches.length;
      onToast?.(`Ticked off ${n} item${n === 1 ? '' : 's'} bought as another brand.`, 'success');
    } catch (err) {
      onToast?.(
        err?.response?.data?.detail ?? "Couldn't update the list — items left as-is.",
        'error',
      );
    } finally {
      setSubmitting(false);
      onDone?.();
    }
  };

  return (
    <Sheet title="Bought as another brand?" onClose={() => !submitting && onDone?.()}>
      <p className="text-gray-300">
        You bought products that look like a different brand of something on
        the list. Mark those rows as done?
      </p>
      <ul className="mt-3 divide-y divide-gray-700">
        {proposals.map((p) => (
          <li key={p.shopping_row_id}>
            <label className="flex items-center gap-3 min-h-[64px] py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={checked.has(p.shopping_row_id)}
                onChange={() => toggle(p.shopping_row_id)}
                className="h-5 w-5 flex-shrink-0 accent-brand-orange"
              />
              <span className="flex-1 min-w-0">
                <span className="block text-base font-semibold leading-tight break-words">{p.shopping_name}</span>
                <span className="block text-sm text-gray-400 break-words">
                  Bought {p.bought_name}
                  {p.amount && p.amount !== 1 ? ` ×${p.amount % 1 === 0 ? p.amount : p.amount.toFixed(1)}` : ''}
                </span>
              </span>
              {p.confidence === 'medium' && <span className="text-sm text-warn">Uncertain</span>}
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-col gap-2">
        <button type="button" disabled={submitting} className="btn-primary" onClick={confirm}>
          {submitting ? 'Marking…' : 'Mark selected as done'}
        </button>
        <button type="button" disabled={submitting} className="btn-text" onClick={() => onDone?.()}>Skip</button>
      </div>
    </Sheet>
  );
}
