// Run with `npm test` (node's built-in test runner; no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  afterRowUpdateFailed, applyRowAnswer, basketToApply, busyRetryDelay, buyHintText, clearedToast, estimatedTotal, isRequirementRow,
  normalizeShoppingRows, printRow, removeFromBasket, restoredToast, rollbackAfterDelete,
  rowAlreadyGone, rowContext, shownProduct, stepTarget, steppedRow, swapAnswer, undoMerge, unknownBuyProducts, variantChips,
} from './shoppingHints.js';

const display = (dim, extra = {}) => ({ qty_text: '1', unit_abbr: null, unit_dimension: dim, ...extra });

test('mass and volume rows are requirements; packages and pieces are not', () => {
  assert.equal(isRequirementRow({ display: display('volume') }), true);
  assert.equal(isRequirementRow({ display: display('mass') }), true);
  assert.equal(isRequirementRow({ display: display('package') }), false);
  assert.equal(isRequirementRow({ display: display('count') }), false);
  assert.equal(isRequirementRow({}), false);
});

test('the buy hint says how many packages, then which product (the count survives truncation)', () => {
  const concept = { product_id: 1, display: display('volume', {
    buy_product_id: 7, buy_product_name: 'Vispikerma 2 dl', buy_count: 2, approx: false }) };
  assert.equal(buyHintText(concept), 'Buy 2 pkt: Vispikerma 2 dl');
  const estimated = { product_id: 1, display: display('mass', {
    buy_product_id: 8, buy_product_name: 'Vehnäjauho 2 kg', buy_count: 1, approx: true }) };
  assert.equal(buyHintText(estimated), 'Buy ≈1 pkt: Vehnäjauho 2 kg');
  const packages = { product_id: 1, display: display('package', {
    buy_product_id: 9, buy_product_name: 'Kevytmaito 1 l', buy_count: 2 }) };
  assert.equal(buyHintText(packages), 'Buy: Kevytmaito 1 l');
});

test('a product bought as itself needs a hint only for a requirement', () => {
  const sku = { product_id: 5, display: display('package', { buy_product_id: 5, buy_product_name: 'X', buy_count: 3 }) };
  assert.equal(buyHintText(sku), '');
  const need = { product_id: 5, display: display('volume', { buy_product_id: 5, buy_product_name: 'X', buy_count: 2 }) };
  assert.equal(buyHintText(need), 'Buy 2 pkt');
  assert.equal(buyHintText({ product_id: 5, display: display('package') }), '');
});

test('the stepper turns a requirement into packages and steps other rows by one', () => {
  const need = { amount: 3, display: display('volume', { buy_count: 2 }) };
  assert.deepEqual(stepTarget(need, +1), { body: { amount: 3, unit_id: null } });
  assert.deepEqual(stepTarget(need, -1), { body: { amount: 1, unit_id: null } });
  assert.deepEqual(stepTarget({ amount: 3, display: display('mass', { buy_count: 1 }) }, -1), { remove: true });
  assert.deepEqual(stepTarget({ amount: 2, display: display('package') }, +1), { body: { amount: 3 } });
  assert.deepEqual(stepTarget({ amount: 1, display: display('package') }, -1), { remove: true });
  assert.deepEqual(stepTarget({ amount: 1.5, display: display('count') }, -1), { body: { amount: 0.5 } });
});

test('the optimistic row shows the new amount, so a quick second tap counts from it', () => {
  const row = { id: 11, amount: 3, unit_id: 5, display: {
    qty_text: '3 dl', unit_abbr: 'dl', unit_dimension: 'volume', buy_count: 1, approx: true, buy_product_id: 7 } };
  const stepped = steppedRow(row, stepTarget(row, +1).body);
  assert.equal(stepped.amount, 2);
  assert.equal(stepped.unit_id, null);
  assert.equal(stepped.display.qty_text, '2');
  assert.equal(stepped.display.unit_dimension, 'package');
  assert.equal(stepped.display.buy_count, 2);
  assert.equal(stepped.display.approx, false);
  assert.equal(stepped.display.buy_product_id, 7);
  // The double tap: the row already counts the first step.
  assert.deepEqual(stepTarget(stepped, +1), { body: { amount: 3 } });
});

test('steppedRow keeps the unit and its abbreviation when there is one', () => {
  const row = { amount: 500, unit_id: 3, display: { qty_text: '500 g', unit_abbr: 'g', unit_dimension: 'mass' } };
  const stepped = steppedRow(row, { amount: 501 });
  assert.equal(stepped.unit_id, 3);
  assert.equal(stepped.display.unit_dimension, 'mass');
  assert.equal(stepped.display.qty_text, '501 g');
});

test('steppedRow of a package row has only the number', () => {
  const row = { amount: 1, unit_id: null, display: { qty_text: '1', unit_abbr: null, unit_dimension: 'package' } };
  assert.equal(steppedRow(row, { amount: 2 }).display.qty_text, '2');
});

test('steppedRow leaves the row alone and does not invent a display', () => {
  const row = { id: 4, amount: 2, note: 'x' };
  const stepped = steppedRow(row, { amount: 3 });
  assert.equal(stepped.amount, 3);
  assert.equal(stepped.unit_id, undefined);
  assert.equal('display' in stepped, false);
  assert.deepEqual(row, { id: 4, amount: 2, note: 'x' });
});

test('undoMerge puts only the amount back, keeping ticks and pins made meanwhile', () => {
  const prevRow = { id: 5, amount: 1, done: false, pinned: false, unit_id: null, display: { qty_text: '1', unit_abbr: null } };
  const otherRow = { id: 6, amount: 1, done: false, pinned: false, unit_id: null, display: { qty_text: '1', unit_abbr: null } };
  const list = [
    { id: 5, amount: 2, done: true, pinned: true, unit_id: null, display: { qty_text: '2', unit_abbr: null } },
    otherRow,
  ];
  const next = undoMerge(list, 5, prevRow);
  assert.equal(next[0].amount, 1);
  assert.equal(next[0].display.qty_text, '1');
  assert.equal(next[0].done, true);
  assert.equal(next[0].pinned, true);
  assert.equal(next[1], otherRow);
});

test('applyRowAnswer keeps the local tick and pin', () => {
  const local = { id: 5, amount: 1, done: true, pinned: true };
  const server = { id: 5, amount: 2, done: false, pinned: false, note: 'x' };
  assert.deepEqual(applyRowAnswer(local, server), { id: 5, amount: 2, done: true, pinned: true, note: 'x' });
});

test('applyRowAnswer keeps an untick', () => {
  const local = { id: 5, amount: 1, done: false, pinned: false };
  const server = { id: 5, amount: 3, done: true, pinned: true };
  const next = applyRowAnswer(local, server);
  assert.equal(next.done, false);
  assert.equal(next.pinned, false);
  assert.equal(next.amount, 3);
});

test('swapAnswer applies the answer to one row and keeps its tick and pin', () => {
  const list = [
    { id: 1, done: true, pinned: true, product_id: 3 },
    { id: 2, done: false, pinned: false, product_id: 4 },
  ];
  const result = swapAnswer(list, 1, { id: 1, done: false, pinned: false, product_id: 9 });
  assert.equal(result[0].product_id, 9);
  assert.equal(result[0].done, true);
  assert.equal(result[0].pinned, true);
  assert.equal(result[1], list[1]);
});

test('the estimated total prices the product to buy and skips done rows', () => {
  const prices = new Map([[7, { unit_price: 1.5 }], [2, { unit_price: 3 }], [3, { unit_price: 10 }]]);
  const list = [
    { product_id: 1, amount: 3, display: display('volume', { buy_product_id: 7, buy_count: 2 }) },
    { product_id: 2, amount: 2, display: display('package', { buy_product_id: 2, buy_count: 2 }) },
    { product_id: 3, amount: 1, done: true, display: display('package', { buy_product_id: 3, buy_count: 1 }) },
    { product_id: 4, amount: 1, display: display('package', { buy_product_id: 4, buy_count: 1 }) },
    { product_id: 2, amount: 2 },
  ];
  assert.equal(estimatedTotal(list, prices), 2 * 1.5 + 2 * 3 + 2 * 3);
});

test('print rows send Storage\'s quantity text, notes print their text', () => {
  const item = { product_id: 1, amount: 3.5, note: 'Reseptistä: A',
    display: display('volume', { qty_text: '3,5 dl', unit_abbr: 'dl' }) };
  assert.deepEqual(printRow(item, { name: 'Kerma' }),
    { name: 'Kerma', amount: 3.5, unit: 'dl', qty_text: '3,5 dl', done: false, note: 'Reseptistä: A' });
  assert.deepEqual(printRow({ product_id: 2, amount: 1, note: 'Kakku' }, { name: 'Muistilappu' }),
    { name: 'Kakku', amount: 1, unit: '', qty_text: '', done: false, note: '' });
});

test('rows from the API get numeric amounts and boolean flags', () => {
  assert.deepEqual(normalizeShoppingRows([{ id: 1, amount: '2.5', done: 0, auto_added: 1 }]),
    [{ id: 1, amount: 2.5, done: false, auto_added: true }]);
  assert.deepEqual(normalizeShoppingRows(null), []);
});

test('only basket items whose scan cleared nothing are applied again', () => {
  const basket = [
    { product_id: 1, amount: 1, cleared: true },
    { product_id: 2, amount: 6, cleared: false },
  ];
  assert.deepEqual(basketToApply(basket), [{ product_id: 2, amount: 6 }]);
});

test('correcting an over-scan takes the newest scans of that product out of the basket', () => {
  const basket = [
    { product_id: 1, amount: 2, cleared: false },
    { product_id: 2, amount: 1, cleared: true },
    { product_id: 1, amount: 1, cleared: true },
  ];
  assert.deepEqual(removeFromBasket(basket, 1, 2), [
    { product_id: 1, amount: 1, cleared: false },
    { product_id: 2, amount: 1, cleared: true },
  ]);
});

test('the toast names the rows a purchase took off the list', () => {
  const names = new Map([[1, 'Maito'], [2, 'Kerma']]);
  assert.equal(clearedToast([{ id: 9, product_id: 1, removed: true, amount: 0 },
    { id: 8, product_id: 2, removed: false, amount: 1 }], names), 'Off the shopping list: Maito, Kerma');
  assert.equal(clearedToast([], names), '');
});

test('the toast names the rows an undone scan put back on the list', () => {
  const names = new Map([[1, 'Maito'], [2, 'Kerma']]);
  assert.equal(restoredToast([{ id: 9, product_id: 1, amount: 1 }, { id: 8, product_id: 2, amount: 3 }], names),
    'Back on the shopping list: Maito, Kerma');
  assert.equal(restoredToast([], names), '');
});

const byId = (...ps) => new Map(ps.map((p) => [p.id, p]));
const cream = { id: 1, name: 'Crème fraîche', kind: 'concept', product_group_id: 9 };
const pirkka = { id: 7, name: 'Pirkka creme fraiche 150g', picture_filename: 'p.png', product_group_id: 9 };
const conceptRow = (extra = {}) => ({ id: 5, product_id: 1, note: 'From recipe: Piirakka',
  display: display('package', { buy_product_id: 7, buy_product_name: pirkka.name, buy_count: 1, ...extra }) });

test('a generic row is shown as the product to buy when the app knows it', () => {
  assert.equal(shownProduct(conceptRow(), byId(cream, pirkka)), pirkka);
});

test('shownProduct falls back to the row product (unknown buy product, no pick, own product)', () => {
  assert.equal(shownProduct(conceptRow(), byId(cream)), cream);
  assert.equal(shownProduct(conceptRow({ buy_product_id: null }), byId(cream, pirkka)), cream);
  assert.equal(shownProduct({ product_id: 7, display: display('package', { buy_product_id: 7 }) },
    byId(pirkka)), pirkka);
});

test('the context line names the generic item, then the note', () => {
  assert.equal(rowContext(conceptRow(), cream, pirkka), 'Crème fraîche · 📝 From recipe: Piirakka');
  assert.equal(rowContext(conceptRow(), cream, cream), '📝 From recipe: Piirakka');
  assert.equal(rowContext({ ...conceptRow(), note: '' }, cream, cream), '');
});

test('when the name already shows the product, the hint keeps only the count', () => {
  assert.equal(buyHintText(conceptRow(), true), '');
  const need = conceptRow({ unit_dimension: 'mass', buy_count: 2 });
  assert.equal(buyHintText(need, true), 'Buy 2 pkt');
  assert.equal(buyHintText(need), `Buy 2 pkt: ${pirkka.name}`);
});

test('variant chips need a choice', () => {
  assert.deepEqual(variantChips([pirkka]), []);
  assert.deepEqual(variantChips([pirkka, cream]), [pirkka, cream]);
  assert.deepEqual(variantChips(undefined), []);
});

test('buy products missing from the cache are listed once, done rows ignored', () => {
  const rows = [conceptRow(), conceptRow(), { ...conceptRow({ buy_product_id: 8 }), done: true }];
  assert.deepEqual(unknownBuyProducts(rows, byId(cream)), [7]);
  assert.deepEqual(unknownBuyProducts(rows, byId(cream, pirkka)), []);
});

test('printRow takes the shown product name', () => {
  assert.equal(printRow(conceptRow(), pirkka).name, pirkka.name);
});

test('a busy scraper is waited out for about 45 seconds, then the search gives up', () => {
  assert.equal(busyRetryDelay(0), 1500);
  assert.equal(busyRetryDelay(29), 1500);
  assert.equal(busyRetryDelay(30), null);
});

const httpError = (status) => ({ response: { status } });

test('a 404 delete leaves the row gone', () => {
  const prev = [{ id: 1 }];
  assert.equal(rollbackAfterDelete(prev, { id: 2 }, 0, httpError(404)), prev);
});

test('a failed delete puts the row back where it was', () => {
  const prev = [{ id: 1 }, { id: 2 }];
  const out = rollbackAfterDelete(prev, { id: 9 }, 1, httpError(500));
  assert.deepEqual(out, [{ id: 1 }, { id: 9 }, { id: 2 }]);
});

test('an unknown index puts the row back at the start or the end', () => {
  const prev = [{ id: 1 }, { id: 2 }];
  assert.deepEqual(rollbackAfterDelete(prev, { id: 9 }, undefined, httpError(500)),
    [{ id: 9 }, { id: 1 }, { id: 2 }]);
  assert.deepEqual(rollbackAfterDelete(prev, { id: 9 }, -1, httpError(500)),
    [{ id: 9 }, { id: 1 }, { id: 2 }]);
  assert.deepEqual(rollbackAfterDelete(prev, { id: 9 }, 99, httpError(500)),
    [{ id: 1 }, { id: 2 }, { id: 9 }]);
});

test('a poll that already brought the row back is left as it is', () => {
  const prev = [{ id: 9 }, { id: 1 }];
  assert.equal(rollbackAfterDelete(prev, { id: 9 }, 1, httpError(500)), prev);
});

test('rowAlreadyGone is true only for a 404', () => {
  assert.equal(rowAlreadyGone(httpError(404)), true);
  assert.equal(rowAlreadyGone(httpError(500)), false);
  assert.equal(rowAlreadyGone(new Error('network')), false);
  assert.equal(rowAlreadyGone(undefined), false);
});

test('an update of a row that is already gone drops the row', () => {
  const prev = [{ id: 1, done: false }, { id: 2, done: true }];
  const undo = (row) => (row.id === 2 ? { ...row, done: false } : row);
  assert.deepEqual(afterRowUpdateFailed(prev, 2, undo, httpError(404)), [{ id: 1, done: false }]);
});

test('a failed update of a row puts the previous row back', () => {
  const prev = [{ id: 1, amount: 3 }, { id: 2, amount: 1 }];
  const undo = (row) => (row.id === 1 ? { ...row, amount: 2 } : row);
  const expected = [{ id: 1, amount: 2 }, { id: 2, amount: 1 }];
  assert.deepEqual(afterRowUpdateFailed(prev, 1, undo, httpError(500)), expected);
  assert.deepEqual(afterRowUpdateFailed(prev, 1, undo, new Error('Network Error')), expected);
});

test('a pin on a row that is gone is undone on the product\'s other rows', () => {
  const prev = [{ id: 1, product_id: 7, pinned: true }, { id: 2, product_id: 7, pinned: true }];
  const undo = (row) => (row.product_id === 7 ? { ...row, pinned: false } : row);
  assert.deepEqual(afterRowUpdateFailed(prev, 1, undo, httpError(404)),
    [{ id: 2, product_id: 7, pinned: false }]);
});
