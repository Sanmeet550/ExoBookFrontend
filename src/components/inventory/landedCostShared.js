/**
 * Landed costs: states, labels and the rules the screens follow (pure functions, tested in
 * landedCostShared.test.js). Backend: services/valuation/landed_costs.py, LANDED_COSTS.md.
 *
 *   draft  --Compute-->  computed  --Validate-->  posted ("Validated")
 *     ^  Reset to Draft      |                       |  Reverse: a new draft with the opposite allocation
 *     +----------------------+                       v
 *   cancel (draft / computed only)
 */
export const STATES = { draft: 'Draft', computed: 'Computed', posted: 'Validated', cancel: 'Cancelled' };
export const STATE_COLORS = { Draft: 'default', Computed: 'info', Validated: 'success', Cancelled: 'error' };
export const STATE_STEPS = ['draft', 'computed', 'posted'];

export const COST_TYPES = [['freight', 'Freight'], ['customs', 'Customs'], ['insurance', 'Insurance'],
  ['transport', 'Transportation'], ['handling', 'Handling'], ['other', 'Other']];
export const SPLITS = [['equal', 'Equal'], ['by_quantity', 'By Quantity'], ['by_current_cost', 'By Current Cost'],
  ['by_weight', 'By Weight'], ['by_volume', 'By Volume']];
export const labelOf = (pairs, key) => (pairs.find(([k]) => k === key) || [key, key || ''])[1];

/** What the document can do now, for a user with these rights ({ write, validate, cancel, delete }). */
export function actionsFor(record, rights = {}, enabled = true) {
  // Landed costs disabled for the company (Accounting settings): nothing is edited or processed any more; a draft can
  // still be cancelled or deleted, and the validated history stays readable (the server enforces the same).
  const state = record?.state || 'draft';
  const saved = Boolean(record?.id);
  const editable = state === 'draft' || state === 'computed';
  return {
    editable: enabled && editable && Boolean(rights.write),
    compute: enabled && saved && editable && Boolean(rights.validate),
    validate: enabled && saved && state === 'computed' && Boolean(rights.validate),
    resetToDraft: enabled && saved && (state === 'computed' || state === 'cancel') && Boolean(rights.write),
    cancel: saved && editable && Boolean(rights.cancel),
    reverse: enabled && saved && state === 'posted' && !record.reversed_by_id && !record.reversal_of_id && Boolean(rights.validate),
    remove: saved && (state === 'draft' || state === 'cancel') && Boolean(rights.delete),
  };
}

/** Why a landed cost cannot be validated yet ('' when it can): the server checks the same. */
export function validationBlocker(header, lines) {
  if (!header?.journal_id) return 'Choose the Journal of the landed cost first.';
  const missing = (lines || []).find((l) => (l.product_id || l.name || l.unit_price) && !l.split_method);
  if (missing) return `Choose the split method of "${missing.name || 'the line'}" first.`;
  return '';
}

/** Changing these sends a computed landed cost back to draft (the computation is discarded by the server). */
export const INVALIDATING_KEYS = ['picking_ids', 'line_ids', 'currency_id'];
export const invalidatesComputation = (payloadKeys) => payloadKeys.some((key) => INVALIDATING_KEYS.includes(key));

/** Eligible receipt rows (one per received product) grouped per receipt, in the order received. */
export function groupReceipts(rows) {
  const byPicking = new Map();
  (rows || []).forEach((row) => {
    if (!byPicking.has(row.picking_id)) {
      byPicking.set(row.picking_id, {
        picking_id: row.picking_id, picking_name: row.picking_name, purchase_order_name: row.purchase_order_name,
        partner_name: row.partner_name, date_done: row.date_done, warehouse_name: row.warehouse_name, lines: [],
      });
    }
    byPicking.get(row.picking_id).lines.push(row);
  });
  return [...byPicking.values()];
}

/** Exact decimal helpers on strings (no floats for money): a * b and a / b rounded to `places`. */
const SCALE = 12;
const toUnits = (value) => {
  const text = String(value ?? '0').trim() || '0';
  if (!/^-?\d*(\.\d*)?$/.test(text)) return null;
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = text.replace('-', '').split('.');
  const units = BigInt(whole || '0') * 10n ** BigInt(SCALE) + BigInt((fraction + '0'.repeat(SCALE)).slice(0, SCALE));
  return negative ? -units : units;
};
const fromUnits = (units, places) => {
  const factor = 10n ** BigInt(SCALE - places);
  const half = factor / 2n;
  const negative = units < 0n;
  let abs = negative ? -units : units;
  abs = (abs + half) / factor; // half up
  const text = abs.toString().padStart(places + 1, '0');
  const result = places ? `${text.slice(0, -places)}.${text.slice(-places)}` : text;
  return negative && /[1-9]/.test(result) ? `-${result}` : result;
};

/** quantity x unit price x (1 - discount %), rounded to the currency (taxes excluded, as typed: an estimate). */
export function lineSubtotal(quantity, unitPrice, discount = '0', places = 2) {
  const q = toUnits(quantity);
  const p = toUnits(unitPrice);
  const d = toUnits(discount || '0');
  if (q === null || p === null || d === null) return '';
  const S = 10n ** BigInt(SCALE);
  const gross = (q * p) / S;
  const net = (gross * (100n * S - d)) / (100n * S);
  return fromUnits(net, places);
}

/** Per-unit value: amount / quantity rounded to `places` (empty when there is no quantity). */
export function perUnit(amount, quantity, places = 4) {
  const a = toUnits(amount);
  const q = toUnits(quantity);
  if (a === null || q === null || q === 0n) return '';
  return fromUnits((a * 10n ** BigInt(SCALE)) / q, places);
}

/** The payload line of an edited line (the server computes subtotal, taxes and the capitalized amount). */
export const linePayload = (line) => ({
  product_id: line.product_id || null,
  name: (line.name || '').trim() || null,
  cost_type: line.cost_type || null,
  split_method: line.split_method || null,
  vendor_id: line.vendor_id || null,
  vendor_bill_line_id: line.vendor_bill_line_id || null,
  quantity: line.quantity === '' || line.quantity === null || line.quantity === undefined ? '1' : String(line.quantity),
  unit_price: line.unit_price === '' || line.unit_price === null || line.unit_price === undefined ? '0' : String(line.unit_price),
  discount: line.discount ? String(line.discount) : null,
  tax_ids: (line.tax_ids || []).map(Number),
});

/** Server error text, field messages first ("Validation failed." alone says nothing). */
export const errorMessage = (err, fallback = 'The request failed.') => {
  const fields = Object.values(err?.fieldErrors || {}).filter(Boolean);
  return fields.length ? fields.join(' ') : (err?.message || fallback);
};
