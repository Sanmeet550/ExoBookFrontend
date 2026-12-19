/**
 * Quality screen rules (backend services/quality/engine.py, QUALITY.md), kept free of React so Node can test them.
 */
export const TRIGGERS = [
  { value: 'receipt', label: 'Incoming Goods' },
  { value: 'operation', label: 'Work Order Operation' },
  { value: 'production', label: 'Final Inspection' },
];
export const TEST_TYPES = [
  { value: 'pass_fail', label: 'Pass - Fail' },
  { value: 'measure', label: 'Measure' },
  { value: 'instructions', label: 'Instructions' },
];
export const FAILURES = [
  { value: 'none', label: 'Record Only' },
  { value: 'block', label: 'Block' },
  { value: 'rework', label: 'Rework' },
  { value: 'scrap', label: 'Scrap' },
];
export const CHECK_STATES = {
  none: { label: 'To Do', color: 'default' },
  pass: { label: 'Passed', color: 'success' },
  fail: { label: 'Failed', color: 'error' },
  cancel: { label: 'Cancelled', color: 'default' },
};

export const labelOf = (options, value) => options.find((o) => o.value === value)?.label || value || '';

/** The failure actions a trigger allows (incoming goods are not reworked). */
export const failuresFor = (trigger) => FAILURES.filter((f) => !(trigger === 'receipt' && f.value === 'rework'));

/** The tolerance as text: "9.5 – 10.5 mm", "≥ 2", "≤ 4 kg". */
export function toleranceText(check) {
  const low = check.tolerance_min == null || check.tolerance_min === '' ? null : Number(check.tolerance_min);
  const high = check.tolerance_max == null || check.tolerance_max === '' ? null : Number(check.tolerance_max);
  const unit = check.norm_unit ? ` ${check.norm_unit}` : '';
  if (low !== null && high !== null) return `${low} – ${high}${unit}`;
  if (low !== null) return `≥ ${low}${unit}`;
  if (high !== null) return `≤ ${high}${unit}`;
  return '';
}

/** Whether a measure is within the tolerance (null: nothing entered). The server decides; this is the preview. */
export function measureVerdict(check, measure) {
  if (measure === '' || measure == null || Number.isNaN(Number(measure))) return null;
  const value = Number(measure);
  const low = check.tolerance_min == null || check.tolerance_min === '' ? null : Number(check.tolerance_min);
  const high = check.tolerance_max == null || check.tolerance_max === '' ? null : Number(check.tolerance_max);
  return (low === null || value >= low) && (high === null || value <= high) ? 'pass' : 'fail';
}

/** Body of POST /quality/check/{id}/do. */
export function checkPayload(check, values, result) {
  const body = { note: values.note ? values.note : null };
  if (check.test_type === 'measure') body.measure = String(values.measure);
  else if (check.test_type !== 'instructions') body.result = result;
  const failing = check.test_type === 'measure' ? measureVerdict(check, values.measure) === 'fail' : result === 'fail';
  if (failing && values.qty_failed !== '' && values.qty_failed != null) body.qty_failed = String(values.qty_failed);
  if (values.lot_id) body.lot_id = Number(values.lot_id);
  return body;
}

/** Create / update body of a control point: ids as numbers, decimals as strings, fields of other triggers emptied. */
export function pointPayload(form) {
  const id = (v) => (v === '' || v == null ? null : Number(v));
  const dec = (v) => (v === '' || v == null ? null : String(v));
  const trigger = form.trigger || 'receipt';
  const measure = form.test_type === 'measure';
  // one field per control for what differs between them (the form shows the one of the control chosen)
  const pickingType = trigger === 'production' ? (form.production_type_id ?? form.picking_type_id) : form.picking_type_id;
  const failure = trigger === 'receipt' ? (form.on_failure_receipt ?? form.on_failure) : form.on_failure;
  return {
    title: form.title, sequence: form.sequence === '' || form.sequence == null ? 10 : Number(form.sequence), trigger,
    product_id: id(form.product_id), categ_id: id(form.categ_id),
    picking_type_id: trigger === 'operation' ? null : id(pickingType),
    operation_id: trigger === 'operation' ? id(form.operation_id) : null,
    test_type: form.test_type || 'pass_fail',
    norm: measure ? dec(form.norm) : null, tolerance_min: measure ? dec(form.tolerance_min) : null,
    tolerance_max: measure ? dec(form.tolerance_max) : null, norm_unit: measure ? (form.norm_unit || null) : null,
    on_failure: form.test_type === 'instructions' ? 'none' : (failure || 'none'),
    instructions: form.instructions || null,
  };
}

/** Where a check comes from, for the lists. */
export const documentOf = (check) => check.picking_name || [check.production_name, check.workorder_name].filter(Boolean).join(' / ');
