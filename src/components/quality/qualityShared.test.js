import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPayload, failuresFor, measureVerdict, pointPayload, toleranceText } from './qualityShared.js';

const measured = { test_type: 'measure', tolerance_min: '9.5', tolerance_max: '10.5', norm_unit: 'mm' };

test('tolerance text and the measure preview', () => {
  assert.equal(toleranceText(measured), '9.5 – 10.5 mm');
  assert.equal(toleranceText({ tolerance_min: '2' }), '≥ 2');
  assert.equal(measureVerdict(measured, ''), null);
  assert.equal(measureVerdict(measured, '10.5'), 'pass');
  assert.equal(measureVerdict(measured, '11.2'), 'fail');
});

test('check payloads: pass / fail, measure, rejected quantity only when failing', () => {
  const passFail = { test_type: 'pass_fail' };
  assert.deepEqual(checkPayload(passFail, { qty_failed: '2', note: '' }, 'pass'), { note: null, result: 'pass' });
  assert.deepEqual(checkPayload(passFail, { qty_failed: '2', note: 'Warped' }, 'fail'),
    { note: 'Warped', result: 'fail', qty_failed: '2' });
  assert.deepEqual(checkPayload(measured, { measure: '10', qty_failed: '1' }), { note: null, measure: '10' });
  assert.deepEqual(checkPayload(measured, { measure: '12', qty_failed: '1' }), { note: null, measure: '12', qty_failed: '1' });
  assert.deepEqual(checkPayload({ test_type: 'instructions' }, {}), { note: null });
});

test('point payloads keep only the fields of the control chosen', () => {
  assert.deepEqual(failuresFor('receipt').map((f) => f.value), ['none', 'block', 'scrap']);
  const receipt = pointPayload({ title: 'Flat', trigger: 'receipt', test_type: 'pass_fail', picking_type_id: '3',
    operation_id: '7', on_failure: 'rework', on_failure_receipt: 'block', production_type_id: '9' });
  assert.equal(receipt.picking_type_id, 3);
  assert.equal(receipt.operation_id, null);
  assert.equal(receipt.on_failure, 'block');
  const op = pointPayload({ title: 'Cut', trigger: 'operation', test_type: 'measure', operation_id: '7', picking_type_id: '3',
    tolerance_min: '1', tolerance_max: '2', on_failure: 'rework' });
  assert.deepEqual([op.operation_id, op.picking_type_id, op.tolerance_min, op.on_failure], [7, null, '1', 'rework']);
  const final = pointPayload({ title: 'Look', trigger: 'production', test_type: 'instructions', production_type_id: '9',
    picking_type_id: '3', on_failure: 'scrap', norm: '5' });
  assert.deepEqual([final.picking_type_id, final.on_failure, final.norm], [9, 'none', null]);
});
