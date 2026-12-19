/**
 * Manufacturing screen rules, kept free of React so they are tested with Node's runner (mrpShared.test.js).
 * Labels follow the backend selections (models/mrp.py, models/resource.py, models/product.py).
 */
export const BOM_TYPES = [
  { value: 'normal', label: 'Manufacture this product' },
  { value: 'phantom', label: 'Kit' },
  { value: 'subcontract', label: 'Subcontracting' },
];
export const CONSUMPTION = [
  { value: 'flexible', label: 'Allowed' },
  { value: 'warning', label: 'Allowed with warning' },
  { value: 'strict', label: 'Blocked' },
];
export const READY_TO_PRODUCE = [
  { value: 'asap', label: 'When components for the 1st operation are available' },
  { value: 'all_available', label: 'When all components are available' },
];
export const TIME_MODES = [
  { value: 'manual', label: 'Set duration manually' },
  { value: 'auto', label: 'Compute from tracked time' },
];
export const MRP_ROLES = [
  { value: 'none', label: 'Not classified' }, { value: 'raw', label: 'Raw Material' },
  { value: 'semi_finished', label: 'Semi-Finished Product' }, { value: 'finished', label: 'Finished Product' },
  { value: 'consumable', label: 'Consumable' },
];
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  .map((label, value) => ({ value, label }));

/** "4.00000000" -> "4", "2.50" -> "2.5": exact decimals from the server, shown without trailing zeros. */
export const trimQty = (value) => {
  if (value === null || value === undefined || value === '') return value;
  let text = String(value);
  if (/^-?[\d.]+e[-+]?\d+$/i.test(text) && Number.isFinite(Number(text))) text = Number(text).toFixed(8); // "0E-8"
  if (!/^-?\d+\.\d+$/.test(text)) return text;
  return text.replace(/0+$/, '').replace(/\.$/, '');
};

/** The listed fields of a record (and of each of its lines) without trailing zeros. */
export const trimFields = (record, fields) => {
  const out = { ...record };
  fields.forEach((f) => { if (f in out) out[f] = trimQty(out[f]); });
  return out;
};

export const labelOf = (options, value) => options.find((o) => o.value === value)?.label ?? (value ?? '');

/** A number field as the API takes it: a decimal string, or null when empty (never NaN). */
export const num = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === '' || Number.isNaN(Number(text))) return null;
  return text;
};

const id = (value) => (value === null || value === undefined || value === '' ? null : Number(value));

/**
 * Lines of a one2many as the API takes them: existing lines keep their id; lines without the required field
 * (an empty row just added) are left out; labels and screen-only keys are dropped.
 *   fields  { name: 'id' | 'num' | 'text' | 'sel' | 'bool' | 'ids' | 'int' }   (sel: a selection, ref: a required link; both left out when empty)
 */
export const linesPayload = (lines, fields, required) => (lines || [])
  .filter((line) => !required || (line[required] !== null && line[required] !== undefined && line[required] !== ''))
  .map((line) => {
    const out = line.id ? { id: line.id } : {};
    Object.entries(fields).forEach(([name, kind]) => {
      const value = line[name];
      if (kind === 'id' || kind === 'ref') out[name] = id(value);
      else if (kind === 'num') out[name] = num(value);
      else if (kind === 'int') out[name] = value === '' || value == null ? null : Math.trunc(Number(value));
      else if (kind === 'bool') out[name] = Boolean(value);
      else if (kind === 'ids') out[name] = (value || []).map(Number);
      else out[name] = value === '' || value == null ? null : String(value).trim();
      if (out[name] === null && kind !== 'id' && kind !== 'text') delete out[name];
    });
    return out;
  });

export const BOM_LINE_FIELDS = {
  sequence: 'int', product_id: 'ref', product_qty: 'num', product_uom_id: 'ref', operation_id: 'id',
  scrap_allowance: 'num', manual_consumption: 'bool', note: 'text',
};
export const BYPRODUCT_FIELDS = {
  product_id: 'ref', product_qty: 'num', product_uom_id: 'ref', operation_id: 'id', cost_share: 'num',
};
export const OPERATION_FIELDS = {
  name: 'text', sequence: 'int', workcenter_id: 'ref', time_mode: 'sel', duration_minutes: 'num',
  setup_minutes: 'num', instructions: 'text',
};
export const ATTENDANCE_FIELDS = { dayofweek: 'int', hour_from: 'num', hour_to: 'num', name: 'text' };

export const bomPayload = (form) => ({
  product_id: id(form.product_id),
  product_qty: num(form.product_qty) || '1',
  ...(form.product_uom_id ? { product_uom_id: id(form.product_uom_id) } : {}),
  type: form.type || 'normal',
  sequence: form.sequence === '' || form.sequence == null ? 10 : Number(form.sequence),
  routing_id: id(form.routing_id),
  consumption: form.consumption || 'warning',
  ready_to_produce: form.ready_to_produce || 'asap',
  scrap_allowance: num(form.scrap_allowance) || '0',
  instructions: form.instructions?.trim() || null,
  ...(form.code?.trim() ? { code: form.code.trim() } : {}),
  subcontractor_ids: (form.subcontractor_ids || []).map(Number),
  line_ids: linesPayload(form.line_ids, BOM_LINE_FIELDS, 'product_id'),
  byproduct_ids: linesPayload(form.byproduct_ids, BYPRODUCT_FIELDS, 'product_id'),
});

export const routingPayload = (form) => ({
  name: form.name?.trim(),
  code: form.code?.trim() || null,
  note: form.note?.trim() || null,
  operation_ids: linesPayload(form.operation_ids, OPERATION_FIELDS, 'workcenter_id')
    .map((op, index) => ({ ...op, name: op.name || `Operation ${index + 1}` })),
});

export const calendarPayload = (form) => ({
  name: form.name?.trim(),
  tz: form.tz?.trim() || 'UTC',
  hours_per_day: num(form.hours_per_day) || '8',
  note: form.note?.trim() || null,
  attendance_ids: linesPayload(form.attendance_ids, ATTENDANCE_FIELDS, 'dayofweek'),
});

export const WORKCENTER_NUMBERS = ['capacity', 'time_efficiency', 'oee_target', 'setup_minutes', 'cleanup_minutes',
  'cost_per_hour', 'cost_per_cycle', 'employee_cost_per_hour'];

export const workcenterPayload = (form) => {
  const out = {
    name: form.name?.trim(), code: form.code?.trim() || null, calendar_id: id(form.calendar_id),
    note: form.note?.trim() || null, alternative_ids: (form.alternative_ids || []).map(Number),
  };
  WORKCENTER_NUMBERS.forEach((field) => { const v = num(form[field]); if (v !== null) out[field] = v; });
  return out;
};

/** 95 -> "1 h 35 min", 30 -> "30 min". */
export const formatMinutes = (minutes) => {
  const exact = Number(minutes) || 0;
  if (exact > 0 && exact < 0.5) return '< 1 min'; // a few seconds of work: not nothing
  const total = Math.round(exact);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
};

/** The structure & cost report as table rows: every component with its depth, its operations after it. */
export const flattenStructure = (report) => {
  const rows = [];
  const walk = (components, operations, depth) => {
    (components || []).forEach((c) => {
      rows.push({ kind: 'component', depth, ...c });
      if (c.children?.length || c.operations?.length) walk(c.children, c.operations, depth + 1);
    });
    (operations || []).forEach((o) => rows.push({ kind: 'operation', depth, ...o }));
  };
  if (report) walk(report.components, report.operations, 0);
  return rows;
};

// ---------------------------------------------------------------- manufacturing orders
const MO_EDIT_ANY_STATE = ['date_start', 'user_id', 'origin', 'priority', 'note'];
const MO_DRAFT_ONLY = ['product_id', 'bom_id', 'product_qty', 'product_uom_id', 'picking_type_id'];

/** The form's values as the API expects them; the draft-only fields are sent while the order is a draft only. */
export function productionPayload(form, existing, state = 'draft') {
  const id = (v) => (v === '' || v == null ? null : Number(v));
  const payload = {};
  const fields = state === 'draft' ? [...MO_DRAFT_ONLY, ...MO_EDIT_ANY_STATE] : MO_EDIT_ANY_STATE;
  fields.forEach((name) => {
    const value = form[name];
    if (['product_id', 'bom_id', 'product_uom_id', 'picking_type_id', 'user_id'].includes(name)) {
      const v = id(value);
      if (v != null || (existing && name === 'bom_id')) payload[name] = v;
    } else if (name === 'product_qty') {
      const v = num(value);
      if (v != null) payload[name] = v;
    } else if (name === 'date_start') {
      if (value) payload[name] = new Date(value).toISOString();
    } else if (name === 'priority') {
      payload[name] = value === '1' || value === true ? '1' : '0';
    } else {
      payload[name] = typeof value === 'string' ? value.trim() || null : value ?? null;
    }
  });
  return payload;
}

// ---------------------------------------------------------------- work order timer
/** Productive minutes of a work order, with the running interval up to `now` (the server's duration is closed time). */
export function liveMinutes(order, now = Date.now()) {
  const closed = Number(order?.duration || 0);
  if (!order?.is_running || !order.timer_started_at) return closed;
  return closed + Math.max(0, (now - new Date(order.timer_started_at).getTime()) / 60000);
}

/** 75.5 -> "01:15:30" (a running clock). */
export function formatClock(minutes) {
  const total = Math.max(0, Math.floor(Number(minutes || 0) * 60));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** What the timer buttons of a work order can do now. */
export function timerActions(order, productionState) {
  const live = ['confirmed', 'progress', 'to_close'].includes(productionState ?? 'confirmed');
  const open = ['ready', 'progress'].includes(order?.state);
  return {
    start: live && open && !order.is_running,
    pause: live && order?.state === 'progress' && order.is_running,
    block: live && open && !order.is_blocked,
    unblock: live && open && order.is_blocked,
    finish: live && open,
    record: live && ['ready', 'progress', 'done'].includes(order?.state),
  };
}

// ---------------------------------------------------------------- producing (phase 4)
/** Units are rounded half-up on the server; the screen shows at most 4 decimals of a planned quantity. */
const round4 = (value) => Math.round(value * 10000) / 10000;

/** What a component move consumes for `quantity` made of an order of `ordered` (move unit). */
export const plannedConsumption = (move, quantity, ordered) => {
  const demand = Number(move.product_uom_qty);
  const made = Number(quantity);
  const total = Number(ordered);
  if (!Number.isFinite(demand) || !Number.isFinite(made) || !(total > 0)) return 0;
  return round4((demand * made) / total);
};

export const AVAILABILITY = {
  none: { label: 'Nothing to reserve', color: 'default' },
  available: { label: 'Components available', color: 'success' },
  partially_available: { label: 'Partially available', color: 'warning' },
  waiting: { label: 'Waiting for components', color: 'error' },
};

/** Serial numbers typed one per line (or separated by commas), blanks dropped. */
export const parseSerials = (text) => String(text || '').split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);

/**
 * Body of POST /mrp/production/{id}/produce from the Produce dialog.
 * values: { qty, backorder ('yes' | 'no' | ''), lot_name, serials (text), expiration_date, consumed: {move_id: qty},
 * confirm_consumption }. Only components whose quantity was changed are sent: the others consume what the bill of
 * materials plans for the quantity made.
 */
export function producePayload(values, production, product) {
  const body = {};
  const qty = num(values.qty);
  const ordered = Number(production.product_qty);
  if (qty !== null && Number(qty) !== ordered) body.qty_producing = qty;
  if (qty !== null && Number(qty) < ordered && values.backorder) body.backorder = values.backorder === 'yes';
  const tracking = product?.tracking || 'none';
  if (tracking === 'lot' && values.lot_name?.trim()) body.lot_name = values.lot_name.trim();
  if (tracking === 'serial') body.serials = parseSerials(values.serials);
  if (tracking !== 'none' && values.expiration_date) body.expiration_date = values.expiration_date;
  const components = Object.entries(values.consumed || {})
    .filter(([, quantity]) => quantity !== '' && quantity !== null && quantity !== undefined)
    .map(([moveId, quantity]) => ({ move_id: Number(moveId), quantity: num(quantity) }))
    .filter((c) => c.quantity !== null);
  if (components.length) body.components = components;
  if (values.confirm_consumption) body.confirm_consumption = true;
  return body;
}

// ---------------------------------------------------------------- planning (phase 5)
export const ROUTES = { manufacture: 'Manufacture', buy: 'Buy', none: 'No route' };

/** Suggestions chosen on the planning screen as POST /mrp/planning/apply lines; applied ones are left out.
 *   edits { key: { quantity, vendor_id } }: a quantity is sent only when it was changed */
export function applyLines(suggestions, selected, edits = {}) {
  return (suggestions || [])
    .filter((s) => selected.has(s.key) && !s.created && s.action !== 'none')
    .map((s) => {
      const edit = edits[s.key] || {};
      const line = { key: s.key };
      const qty = num(edit.quantity);
      if (qty !== null && Number(qty) !== Number(s.quantity)) line.quantity = qty;
      if (s.action === 'buy' && edit.vendor_id) line.vendor_id = Number(edit.vendor_id);
      return line;
    });
}

/** Products to buy among the chosen suggestions that still have no vendor (the server would refuse them). */
export function missingVendors(suggestions, selected, edits = {}) {
  return (suggestions || [])
    .filter((s) => selected.has(s.key) && !s.created && s.action === 'buy' && !s.vendor_id && !edits[s.key]?.vendor_id)
    .map((s) => s.product_name);
}

/** Colour of a capacity cell: none (no working time), ok, high (80 % or more), over (over 100 %). */
export function loadLevel(load) {
  if (load === null || load === undefined || load === '') return 'none';
  const value = Number(load);
  if (value > 100) return 'over';
  if (value >= 80) return 'high';
  return 'ok';
}

// ---------------------------------------------------------------- costing (phase 6)
export const COST_KINDS = [
  ['material', 'Components'], ['labour', 'Labour'], ['workcenter', 'Work Centers'], ['overhead', 'Overhead'],
  ['subcontract', 'Subcontracting'], ['total', 'Total'],
];
const OPTIONAL_KINDS = ['subcontract'];   // shown only when an order has some

/** Rows of the Cost Analysis: expected and actual per kind, and the difference (actual - expected). The expected
 * figures are for the order quantity; once done, the actual ones are for the quantity produced. */
export function costRows(estimate, actual) {
  return COST_KINDS.map(([key, label]) => {
    const expected = estimate ? Number(estimate[key] ?? 0) : null;
    const real = actual ? Number(actual[key] ?? 0) : null;
    return { key, label, expected, actual: real,
      difference: expected === null || real === null ? null : Math.round((real - expected) * 10000) / 10000 };
  }).filter((row) => !OPTIONAL_KINDS.includes(row.key) || Boolean(row.expected) || Boolean(row.actual));
}

// ---------------------------------------------------------------- scrap, unbuild (phase 7)
/** What can be scrapped from an order (GET /mrp/production/{id}/moves): its open components while it runs, its
 * product and by-products once done. One choice per product: [{ product_id, label }]. */
export function scrapChoices(moves, done) {
  const rows = done
    ? moves.products.filter((m) => m.state === 'done')
    : moves.components.filter((m) => !['done', 'cancel'].includes(m.state));
  const seen = new Map();
  rows.forEach((m) => {
    if (!seen.has(m.product_id)) {
      seen.set(m.product_id, { product_id: m.product_id, label: `${m.product_name}${m.byproduct_id ? ' (by-product)' : ''}` });
    }
  });
  return [...seen.values()];
}

const UNBUILD_FIELDS = ['production_id', 'product_id', 'bom_id', 'lot_id', 'product_uom_id', 'location_id', 'location_dest_id'];

/** Create / update body of an unbuild order: ids as numbers (empty: null), the quantity as a string. On update
 * only the fields of the form are sent; with an order, its product and BOM come from the server. */
/**
 * Manufacturing Reports: the request parameters of the filters (empty ones left out, the states joined) and the same
 * as a URL query for the CSV export.
 */
export function reportParams(filters) {
  const params = {};
  for (const [key, value] of Object.entries(filters || {})) {
    if (value === '' || value == null || (Array.isArray(value) && !value.length)) continue;
    params[key === 'states' ? 'state' : key] = Array.isArray(value) ? value.join(',') : value;
  }
  return params;
}

export const reportQuery = (filters) => new URLSearchParams(reportParams(filters)).toString();

/** A report cell as text: money with 2 decimals, quantities without trailing zeros, percentages with %. */
export function reportCell(value, type, formatDateTime = (v) => v) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const number = Number(value);
  if (type === 'money' && !Number.isNaN(number)) {
    return number.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (type === 'qty' && !Number.isNaN(number)) return String(Number(number.toFixed(4)));
  if (type === 'pct' && !Number.isNaN(number)) return `${Number(number.toFixed(2))} %`;
  if (type === 'datetime') return formatDateTime(value);
  return String(value);
}

/** Which filters a report uses (the rest are hidden). */
export const REPORT_FILTERS = {
  orders: ['date', 'product', 'categ', 'warehouse', 'workcenter', 'states'],
  planned_actual: ['date', 'product', 'categ', 'warehouse', 'workcenter', 'states'],
  consumption: ['date', 'product', 'categ', 'warehouse', 'workcenter'],
  cost: ['date', 'product', 'categ', 'warehouse', 'workcenter'],
  workcenter_utilization: ['date', 'workcenter'],
  efficiency: ['date', 'product', 'categ', 'warehouse', 'workcenter'],
  scrap: ['date', 'product', 'categ', 'warehouse', 'workcenter'],
  lead_time: ['date', 'product', 'categ', 'warehouse', 'workcenter'],
  wip: ['date_to', 'product', 'categ', 'warehouse', 'workcenter'],
  finished_goods: ['date_to', 'product', 'categ', 'warehouse'],
};

/** The filters a report sends: only those it uses (wip / finished goods: the end date alone). */
export function filtersFor(name, filters) {
  const used = REPORT_FILTERS[name] || [];
  const keep = {
    date_from: used.includes('date'), date_to: used.includes('date') || used.includes('date_to'),
    product_id: used.includes('product'), categ_id: used.includes('categ'), warehouse_id: used.includes('warehouse'),
    workcenter_id: used.includes('workcenter'), states: used.includes('states'),
  };
  return Object.fromEntries(Object.entries(filters).filter(([key]) => keep[key]));
}

export function unbuildPayload(form, existing) {
  const id = (v) => (v === '' || v == null ? null : Number(v));
  const payload = { note: form.note || null };
  UNBUILD_FIELDS.forEach((name) => { if (!existing || name in form) payload[name] = id(form[name]); });
  if (payload.production_id) { delete payload.product_id; delete payload.bom_id; }
  if (form.product_qty !== undefined && form.product_qty !== '') payload.product_qty = String(form.product_qty);
  Object.keys(payload).forEach((k) => { if (!existing && payload[k] === null) delete payload[k]; });
  return payload;
}
