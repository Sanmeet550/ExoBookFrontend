/**
 * Landed cost screen rules (landedCostShared.js). No test framework is installed: Node's own runner,
 *   node --test src/components/inventory/landedCostShared.test.js     (npm run test)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATES, STATE_STEPS, actionsFor, validationBlocker, errorMessage, groupReceipts, invalidatesComputation, labelOf, lineSubtotal,
  linePayload, perUnit, SPLITS,
} from './landedCostShared.js';

const manager = { write: true, validate: true, cancel: true, delete: true };
const user = { write: true, validate: false, cancel: false, delete: false };

test('states: draft, computed, validated (stored as posted), cancelled', () => {
  assert.deepEqual(STATE_STEPS, ['draft', 'computed', 'posted']);
  assert.equal(STATES.posted, 'Validated');
  assert.equal(STATES.cancel, 'Cancelled');
});

test('a new landed cost can only be saved', () => {
  const a = actionsFor({}, manager);
  assert.equal(a.editable, true);
  assert.equal(a.compute, false);
  assert.equal(a.validate, false);
  assert.equal(a.remove, false);
});

test('draft: compute, cancel, delete; no validate', () => {
  const a = actionsFor({ id: 1, state: 'draft' }, manager);
  assert.equal(a.compute, true);
  assert.equal(a.validate, false, 'validation needs a computation');
  assert.equal(a.cancel, true);
  assert.equal(a.remove, true);
  assert.equal(a.resetToDraft, false);
});

test('computed: validate, compute again, reset to draft, cancel', () => {
  const a = actionsFor({ id: 1, state: 'computed' }, manager);
  assert.equal(a.validate, true);
  assert.equal(a.compute, true);
  assert.equal(a.resetToDraft, true);
  assert.equal(a.cancel, true);
  assert.equal(a.remove, false);
});

test('validated: read-only, can only be reversed (once)', () => {
  const a = actionsFor({ id: 1, state: 'posted' }, manager);
  assert.deepEqual(
    [a.editable, a.compute, a.validate, a.resetToDraft, a.cancel, a.remove, a.reverse],
    [false, false, false, false, false, false, true],
  );
  assert.equal(actionsFor({ id: 1, state: 'posted', reversed_by_id: 2 }, manager).reverse, false);
  assert.equal(actionsFor({ id: 2, state: 'posted', reversal_of_id: 1 }, manager).reverse, false);
});

test('cancelled: reset to draft or delete', () => {
  const a = actionsFor({ id: 1, state: 'cancel' }, manager);
  assert.equal(a.editable, false);
  assert.equal(a.resetToDraft, true);
  assert.equal(a.remove, true);
});

test('an inventory user drafts but cannot compute, validate or cancel', () => {
  const a = actionsFor({ id: 1, state: 'computed' }, user);
  assert.equal(a.editable, true);
  assert.equal(a.compute, false);
  assert.equal(a.validate, false);
  assert.equal(a.cancel, false);
  assert.equal(actionsFor({ id: 1, state: 'posted' }, user).reverse, false);
});

test('receipts, costs and currency invalidate a computation; the description does not', () => {
  assert.equal(invalidatesComputation(['picking_ids']), true);
  assert.equal(invalidatesComputation(['date', 'line_ids']), true);
  assert.equal(invalidatesComputation(['currency_id']), true);
  assert.equal(invalidatesComputation(['description', 'vendor_reference']), false);
});

test('eligible receipt rows grouped per receipt, in order', () => {
  const groups = groupReceipts([
    { picking_id: 5, picking_name: 'WH/IN/5', move_id: 1, product_name: 'A' },
    { picking_id: 7, picking_name: 'WH/IN/7', move_id: 3, product_name: 'C' },
    { picking_id: 5, picking_name: 'WH/IN/5', move_id: 2, product_name: 'B' },
  ]);
  assert.deepEqual(groups.map((g) => [g.picking_name, g.lines.map((l) => l.move_id)]), [['WH/IN/5', [1, 2]], ['WH/IN/7', [3]]]);
  assert.deepEqual(groupReceipts(null), []);
});

test('line subtotal: exact decimals, discount, rounding half up', () => {
  assert.equal(lineSubtotal('3', '33.335'), '100.01'); // 100.005 -> 100.01
  assert.equal(lineSubtotal('1', '0.1'), '0.10');
  assert.equal(lineSubtotal('0.1', '0.2', '0', 4), '0.0200'); // no float error (0.020000000000000004)
  assert.equal(lineSubtotal('2', '100', '10'), '180.00');
  assert.equal(lineSubtotal('1', '-40'), '-40.00');
  assert.equal(lineSubtotal('1', 'abc'), '');
});

test('per unit value', () => {
  assert.equal(perUnit('100', '3'), '33.3333');
  assert.equal(perUnit('100', '0'), '');
});

test('line payload: strings for decimals, defaults, tax ids as numbers', () => {
  assert.deepEqual(linePayload({ product_id: 4, name: ' Freight ', quantity: '', unit_price: '12.5', tax_ids: ['3'] }), {
    product_id: 4, name: 'Freight', cost_type: null, split_method: null, vendor_id: null, vendor_bill_line_id: null,
    quantity: '1', unit_price: '12.5', discount: null, tax_ids: [3],
  });
});

test('labels and error messages', () => {
  assert.equal(labelOf(SPLITS, 'by_weight'), 'By Weight');
  assert.equal(labelOf(SPLITS, 'unknown'), 'unknown');
  assert.equal(errorMessage({ message: 'Validation failed.', fieldErrors: { weight: 'Chair has no weight.' } }), 'Chair has no weight.');
  assert.equal(errorMessage({ message: 'Compute the landed cost first.' }), 'Compute the landed cost first.');
  assert.equal(errorMessage(null, 'x'), 'x');
});

test('disabled landed costs: nothing processed, drafts can still be cancelled or deleted', () => {
  const computed = actionsFor({ id: 1, state: 'computed' }, manager, false);
  assert.deepEqual([computed.editable, computed.compute, computed.validate, computed.resetToDraft], [false, false, false, false]);
  assert.equal(computed.cancel, true);
  assert.equal(actionsFor({ id: 1, state: 'posted' }, manager, false).reverse, false);
  assert.equal(actionsFor({ id: 1, state: 'draft' }, manager, false).remove, true);
});

test('validation needs the journal and a split method on every line', () => {
  assert.match(validationBlocker({}, []), /Journal/);
  assert.match(validationBlocker({ journal_id: 3 }, [{ name: 'Freight', unit_price: '5', split_method: '' }]), /split method of "Freight"/);
  assert.equal(validationBlocker({ journal_id: 3 }, [{ name: 'Freight', unit_price: '5', split_method: 'equal' }]), '');
});
