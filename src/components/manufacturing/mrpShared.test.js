/**
 * Manufacturing screen rules (mrpShared.js), with Node's own runner:
 *   node --test src/components/manufacturing/mrpShared.test.js     (npm run test)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLines, costRows, loadLevel, missingVendors, parseSerials, plannedConsumption, producePayload,
  BOM_TYPES, trimQty, trimFields, bomPayload, calendarPayload, flattenStructure, formatMinutes, labelOf, linesPayload, num, routingPayload,
  workcenterPayload, formatClock, liveMinutes, productionPayload, timerActions, scrapChoices, unbuildPayload,
} from './mrpShared.js';
import { stateLabel, statusSteps, workflowButtons } from '../common/workflowShared.js';

test('num keeps exact decimal strings and drops empty or invalid input', () => {
  assert.equal(num('2.50'), '2.50');
  assert.equal(num(3), '3');
  assert.equal(num(''), null);
  assert.equal(num('abc'), null);
  assert.equal(num(null), null);
});

test('linesPayload keeps ids, drops empty rows and screen-only keys', () => {
  const lines = [
    { id: 7, product_id: 3, product_id__label: 'Leg', product_qty: '4', key: 'x' },
    { key: 'new-1', product_id: '', product_qty: '1' },
    { key: 'new-2', product_id: '9', product_qty: '', manual_consumption: 1 },
  ];
  assert.deepEqual(linesPayload(lines, { product_id: 'id', product_qty: 'num', manual_consumption: 'bool' }, 'product_id'), [
    { id: 7, product_id: 3, product_qty: '4', manual_consumption: false },
    { product_id: 9, manual_consumption: true },
  ]);
});

test('bomPayload: defaults, optional code and lines', () => {
  const payload = bomPayload({
    product_id: '5', product_qty: '', type: '', routing_id: '', code: '  ', sequence: '',
    line_ids: [{ product_id: 2, product_qty: '4', operation_id: '' }], byproduct_ids: [{ product_id: '', product_qty: 1 }],
  });
  assert.equal(payload.product_id, 5);
  assert.equal(payload.product_qty, '1');
  assert.equal(payload.type, 'normal');
  assert.equal(payload.sequence, 10);
  assert.equal(payload.routing_id, null);
  assert.equal('code' in payload, false);
  assert.equal('product_uom_id' in payload, false);   // the server takes the product's production unit
  assert.deepEqual(payload.line_ids, [{ product_id: 2, product_qty: '4', operation_id: null, manual_consumption: false, note: null }]);
  assert.deepEqual(payload.byproduct_ids, []);
});

test('routing and calendar payloads', () => {
  const routing = routingPayload({ name: ' Line ', operation_ids: [
    { workcenter_id: 1, name: '', duration_minutes: '5' }, { workcenter_id: '', name: 'Empty' }] });
  assert.equal(routing.name, 'Line');
  assert.deepEqual(routing.operation_ids, [{ name: 'Operation 1', workcenter_id: 1, duration_minutes: '5', instructions: null }]);
  const calendar = calendarPayload({ name: 'Day', tz: '', attendance_ids: [{ dayofweek: 0, hour_from: '8', hour_to: '12' }] });
  assert.equal(calendar.tz, 'UTC');
  assert.deepEqual(calendar.attendance_ids, [{ dayofweek: 0, hour_from: '8', hour_to: '12', name: null }]);
});

test('workcenterPayload sends only the numbers that are filled', () => {
  const payload = workcenterPayload({ name: 'Cut', capacity: '2', time_efficiency: '', alternative_ids: ['4'] });
  assert.equal(payload.capacity, '2');
  assert.equal('time_efficiency' in payload, false);
  assert.deepEqual(payload.alternative_ids, [4]);
});

test('trimQty drops trailing zeros only', () => {
  assert.equal(trimQty('4.00000000'), '4');
  assert.equal(trimQty('2.50'), '2.5');
  assert.equal(trimQty('100'), '100');
  assert.equal(trimQty(''), '');
  assert.equal(trimQty('0E-8'), '0');
  assert.deepEqual(trimFields({ a: '1.0', b: 'x' }, ['a', 'c']), { a: '1', b: 'x' });
});

test('formatMinutes and labels', () => {
  assert.equal(formatMinutes(30), '30 min');
  assert.equal(formatMinutes(95), '1 h 35 min');
  assert.equal(formatMinutes(120), '2 h');
  assert.equal(formatMinutes(0.2), '< 1 min');
  assert.equal(formatMinutes(0), '0 min');
  assert.equal(labelOf(BOM_TYPES, 'phantom'), 'Kit');
});

test('flattenStructure lists every level with its depth, operations after their components', () => {
  const report = {
    components: [
      { product_name: 'Leg', children: [{ product_name: 'Rod', children: [], operations: [] }], operations: [{ name: 'Weld' }] },
      { product_name: 'Top', children: [], operations: [] },
    ],
    operations: [{ name: 'Assembly' }],
  };
  assert.deepEqual(flattenStructure(report).map((r) => `${r.depth}:${r.product_name || r.name}`),
    ['0:Leg', '1:Rod', '1:Weld', '0:Top', '0:Assembly']);
});

// ---------------------------------------------------------------- phase 3

const FLOW = {
  states: [{ value: 'draft', label: 'Draft', folded: false }, { value: 'confirmed', label: 'Confirmed', folded: false },
    { value: 'cancel', label: 'Cancelled', folded: true }],
  actions: [
    { name: 'confirm', label: 'Confirm', from_states: ['draft'], button: true },
    { name: 'cancel', label: 'Cancel', from_states: ['draft', 'confirmed'], button: true, confirm: 'Sure?' },
    { name: 'block', label: 'Block', from_states: ['confirmed'], button: false },
  ],
};

test('status bar and buttons come from the workflow', () => {
  assert.deepEqual(statusSteps(FLOW, 'draft').map((s) => s.value), ['draft', 'confirmed']);
  assert.deepEqual(statusSteps(FLOW, 'cancel').map((s) => s.value), ['draft', 'confirmed', 'cancel']);
  assert.deepEqual(workflowButtons(FLOW, 'draft').map((a) => a.name), ['confirm', 'cancel']);
  assert.deepEqual(workflowButtons(FLOW, 'confirmed').map((a) => a.name), ['cancel']);  // block is not a button
  assert.deepEqual(workflowButtons(FLOW, 'draft', ['cancel']).map((a) => a.name), ['cancel']);
  assert.equal(stateLabel(FLOW, 'cancel'), 'Cancelled');
  assert.deepEqual(statusSteps(null, 'draft'), []);
});

test('productionPayload sends draft-only fields in draft only', () => {
  const form = { product_id: '3', bom_id: '', product_qty: '2.5', product_uom_id: 4, picking_type_id: 7,
    date_start: '2026-12-21T09:00:00Z', user_id: 1, origin: ' SO1 ', priority: '1', note: '' };
  const draft = productionPayload(form, false, 'draft');
  assert.deepEqual(draft, { product_id: 3, product_qty: '2.5', product_uom_id: 4, picking_type_id: 7,
    date_start: '2026-12-21T09:00:00.000Z', user_id: 1, origin: 'SO1', priority: '1', note: null });
  assert.equal(productionPayload(form, true, 'draft').bom_id, null);  // existing draft: clearing the BOM is sent
  const confirmed = productionPayload(form, true, 'confirmed');
  assert.deepEqual(Object.keys(confirmed).sort(), ['date_start', 'note', 'origin', 'priority', 'user_id']);
});

test('the live timer adds the running interval', () => {
  const now = Date.parse('2026-12-21T10:00:00Z');
  assert.equal(liveMinutes({ duration: '35', is_running: false }, now), 35);
  assert.equal(liveMinutes({ duration: '35', is_running: true, timer_started_at: '2026-12-21T09:30:00Z' }, now), 65);
  assert.equal(formatClock(75.5), '01:15:30');
  assert.equal(formatClock(0), '00:00:00');
});

test('timer buttons follow the work order and its order', () => {
  const running = { state: 'progress', is_running: true, is_blocked: false };
  assert.deepEqual(timerActions(running, 'progress'),
    { start: false, pause: true, block: true, unblock: false, finish: true, record: true });
  const blocked = { state: 'progress', is_running: false, is_blocked: true };
  assert.equal(timerActions(blocked, 'progress').start, true);
  assert.equal(timerActions(blocked, 'progress').unblock, true);
  assert.equal(timerActions({ state: 'pending' }, 'confirmed').start, false);
  assert.equal(timerActions({ state: 'ready' }, 'cancel').start, false);
  assert.equal(timerActions({ state: 'done' }, 'to_close').record, true);
});

test('planned consumption follows the quantity made', () => {
  assert.equal(plannedConsumption({ product_uom_qty: '8.00000000' }, '2', '2.00000000'), 8);
  assert.equal(plannedConsumption({ product_uom_qty: '8' }, '1', '2'), 4);
  assert.equal(plannedConsumption({ product_uom_qty: '1' }, '1', '3'), 0.3333);
  assert.equal(plannedConsumption({ product_uom_qty: '1' }, 'x', '3'), 0);
  assert.equal(plannedConsumption({ product_uom_qty: '1' }, '1', '0'), 0);
});

test('serial numbers are read one per line or comma separated', () => {
  assert.deepEqual(parseSerials(' A1\n\nA2 , A3,'), ['A1', 'A2', 'A3']);
  assert.deepEqual(parseSerials(undefined), []);
});

test('produce payload sends only what differs from the plan', () => {
  const production = { product_qty: '5.00000000' };
  assert.deepEqual(producePayload({ qty: '5', consumed: {} }, production, { tracking: 'none' }), {});
  assert.deepEqual(producePayload({ qty: '2', backorder: 'yes', consumed: { 7: '3', 8: '' } }, production, { tracking: 'none' }),
    { qty_producing: '2', backorder: true, components: [{ move_id: 7, quantity: '3' }] });
  assert.deepEqual(producePayload({ qty: '2', backorder: 'no' }, production, null), { qty_producing: '2', backorder: false });
  // no choice made: the server asks (backorder left out)
  assert.deepEqual(producePayload({ qty: '2', backorder: '' }, production, null), { qty_producing: '2' });
  assert.deepEqual(producePayload({ qty: '5', lot_name: ' L1 ', expiration_date: '2027-01-31', serials: 'x' }, production, { tracking: 'lot' }),
    { lot_name: 'L1', expiration_date: '2027-01-31' });
  assert.deepEqual(producePayload({ qty: '5', serials: 'S1\nS2', confirm_consumption: true }, production, { tracking: 'serial' }),
    { serials: ['S1', 'S2'], confirm_consumption: true });
});

test('apply lines: chosen, not yet applied, with changed quantities and vendors only', () => {
  const suggestions = [
    { key: 'a', action: 'manufacture', quantity: '7', created: null, product_name: 'Table' },
    { key: 'b', action: 'buy', quantity: '13', vendor_id: null, created: null, product_name: 'Leg' },
    { key: 'c', action: 'buy', quantity: '2', vendor_id: 9, created: { id: 1 }, product_name: 'Top' },
    { key: 'd', action: 'none', quantity: '1', created: null, product_name: 'Gift' },
  ];
  const selected = new Set(['a', 'b', 'c', 'd']);
  assert.deepEqual(applyLines(suggestions, selected, { a: { quantity: '7' }, b: { quantity: '20', vendor_id: '4' } }),
    [{ key: 'a' }, { key: 'b', quantity: '20', vendor_id: 4 }]);
  assert.deepEqual(applyLines(suggestions, new Set(['a'])), [{ key: 'a' }]);
  assert.deepEqual(missingVendors(suggestions, selected), ['Leg']);
  assert.deepEqual(missingVendors(suggestions, selected, { b: { vendor_id: 4 } }), []);
});

test('capacity load levels', () => {
  assert.equal(loadLevel(null), 'none');
  assert.equal(loadLevel('6.3'), 'ok');
  assert.equal(loadLevel('80.0'), 'high');
  assert.equal(loadLevel('100.0'), 'high');
  assert.equal(loadLevel('120.5'), 'over');
});

test('cost analysis rows: expected, actual and difference per kind', () => {
  const estimate = { material: '80', labour: '20', workcenter: '42', overhead: '12', total: '154' };
  const actual = { material: '80.00', labour: '15', workcenter: '32', overhead: '11', total: '138' };
  const rows = costRows(estimate, actual);
  assert.deepEqual(rows.map((r) => [r.key, r.expected, r.actual, r.difference]), [
    ['material', 80, 80, 0], ['labour', 20, 15, -5], ['workcenter', 42, 32, -10], ['overhead', 12, 11, -1],
    ['total', 154, 138, -16]]);
  assert.equal(costRows(null, actual)[0].difference, null);
});

test('costRows shows Subcontracting only for orders that have some', () => {
  const plain = costRows({ material: 10, total: 10 }, null).map((r) => r.key);
  assert.ok(!plain.includes('subcontract'));
  const sub = costRows({ material: 40, subcontract: 60, total: 100 }, { material: 40, subcontract: 60, total: 100 });
  assert.deepEqual(sub.find((r) => r.key === 'subcontract'), { key: 'subcontract', label: 'Subcontracting', expected: 60, actual: 60, difference: 0 });
});

test('scrapChoices: open components while running, made products once done', () => {
  const moves = {
    components: [{ product_id: 1, product_name: 'Leg', state: 'assigned' }, { product_id: 1, product_name: 'Leg', state: 'confirmed' },
      { product_id: 2, product_name: 'Top', state: 'done' }],
    products: [{ product_id: 5, product_name: 'Table', state: 'done' }, { product_id: 6, product_name: 'Chips', state: 'done', byproduct_id: 3 }],
  };
  assert.deepEqual(scrapChoices(moves, false), [{ product_id: 1, label: 'Leg' }]);
  assert.deepEqual(scrapChoices(moves, true).map((c) => c.label), ['Table', 'Chips (by-product)']);
});

test('unbuildPayload: ids as numbers, an order supplies its product and BOM', () => {
  assert.deepEqual(unbuildPayload({ production_id: '7', product_id: '3', bom_id: '2', product_qty: 2, lot_id: '' }, false),
    { production_id: 7, product_qty: '2' });
  assert.deepEqual(unbuildPayload({ product_id: '3', product_qty: '1.5', note: 'x' }, false), { note: 'x', product_id: 3, product_qty: '1.5' });
  assert.deepEqual(unbuildPayload({ product_qty: '4', location_id: '' }, true), { note: null, location_id: null, product_qty: '4' });
});

test('report filters: only the ones a report uses, empty ones left out', async () => {
  const { filtersFor, reportParams, reportQuery, reportCell } = await import('./mrpShared.js');
  const filters = { date_from: '2026-12-01', date_to: '2026-12-19', product_id: 4, categ_id: '', warehouse_id: '',
    workcenter_id: 2, states: ['done', 'progress'] };
  assert.deepEqual(reportParams(filtersFor('orders', filters)),
    { date_from: '2026-12-01', date_to: '2026-12-19', product_id: 4, workcenter_id: 2, state: 'done,progress' });
  assert.deepEqual(reportParams(filtersFor('finished_goods', filters)), { date_to: '2026-12-19', product_id: 4 });
  assert.deepEqual(reportParams(filtersFor('workcenter_utilization', filters)),
    { date_from: '2026-12-01', date_to: '2026-12-19', workcenter_id: 2 });
  assert.equal(reportQuery(filtersFor('wip', { date_to: '2026-12-19', product_id: '' })), 'date_to=2026-12-19');
  assert.equal(reportCell('12.500000', 'qty'), '12.5');
  assert.equal(reportCell('133.33', 'pct'), '133.33 %');
  assert.equal(reportCell(null, 'money'), '');
  assert.equal(reportCell(true, 'text'), 'Yes');
});
