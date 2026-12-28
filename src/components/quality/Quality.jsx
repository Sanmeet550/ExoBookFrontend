import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField,
  Typography,
} from '@mui/material';
import { SimpleScreen } from '../inventory/StockConfiguration';
import { ActionDialog } from '../inventory/Valuation';
import { cellSx, errorText, fmtQty, headCellSx } from '../inventory/stockShared';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { qualityCheckService, qualityPointService } from '../../services/resources/qualityService';
import { qualityCheckFilter } from '../../navigation/recordLinks';
import { formatDateTime } from '../../utils/dateTime';
import {
  CHECK_STATES, FAILURES, TEST_TYPES, TRIGGERS, checkPayload, documentOf, failuresFor, labelOf, measureVerdict,
  pointPayload, toleranceText,
} from './qualityShared';

/**
 * Quality (backend api/quality.py, services/quality/engine.py; QUALITY.md): Configuration > Control Points,
 * Operations > Quality Checks, and the checks panel shown on a manufacturing order and on a receipt.
 */
const smallSx = { fontSize: 'var(--font-base)' };

function useCompanyDomain() {
  const { activeCompanyId } = useCompany();
  return activeCompanyId ? [['company_id', '=', Number(activeCompanyId)]] : [];
}

export function StateChip({ check }) {
  const state = CHECK_STATES[check.quality_state] || CHECK_STATES.none;
  return <Chip size="small" label={state.label} color={state.color} variant={check.quality_state === 'none' ? 'outlined' : 'filled'}
    sx={{ height: 24, fontSize: 'var(--font-sm)' }} />;
}

// ---------------------------------------------------------------- doing a check
/** Pass / Fail (pass_fail), the measured value (measure) or Done (instructions), with the rejected quantity. */
export function CheckDialog({ check, onClose, onDone }) {
  const [values, setValues] = useState({ measure: '', qty_failed: '', note: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }));
  const verdict = check.test_type === 'measure' ? measureVerdict(check, values.measure) : null;
  const submit = async (result) => {
    setBusy(result || 'do');
    setError(null);
    try {
      onDone(await qualityCheckService.do(check.id, checkPayload(check, values, result)));
    } catch (err) {
      setError(errorText(err, 'The check could not be recorded.'));
    } finally {
      setBusy(null);
    }
  };
  const showRejected = check.test_type === 'pass_fail' || verdict === 'fail';
  const failure = labelOf(FAILURES, check.point_on_failure || check.on_failure);
  return (
    <ActionDialog title={`${check.name}: ${check.title}`} open onClose={onClose} busy={Boolean(busy)} error={error}
      submitLabel={check.test_type === 'measure' ? 'Record' : (check.test_type === 'instructions' ? 'Done' : 'Pass')}
      onSubmit={() => submit(check.test_type === 'pass_fail' ? 'pass' : null)}>
      <Typography sx={smallSx}>{[check.product_name, fmtQty(check.quantity), documentOf(check)].filter(Boolean).join(' · ')}</Typography>
      {check.instructions && <Alert severity="info" sx={{ ...smallSx, whiteSpace: 'pre-wrap' }}>{check.instructions}</Alert>}
      {check.test_type === 'measure' && (
        <TextField size="small" type="number" label={`Measure${check.norm_unit ? ` (${check.norm_unit})` : ''}`} autoFocus
          value={values.measure} onChange={(e) => set('measure', e.target.value)} inputProps={{ step: 'any' }}
          helperText={`Tolerance ${toleranceText(check)}${verdict ? ` — ${verdict === 'pass' ? 'within' : 'outside: the check fails'}` : ''}`}
          error={verdict === 'fail'} />
      )}
      {showRejected && (
        <TextField size="small" type="number" label="Rejected quantity (empty: all)" value={values.qty_failed}
          onChange={(e) => set('qty_failed', e.target.value)} inputProps={{ min: 0, step: 'any' }}
          helperText={`If it fails: ${failure || 'Record Only'}`} />
      )}
      <TextField size="small" label="Notes" multiline minRows={2} value={values.note} onChange={(e) => set('note', e.target.value)} />
      {check.test_type === 'pass_fail' && (
        <Button color="error" variant="outlined" size="small" disabled={Boolean(busy)} onClick={() => submit('fail')}>
          {busy === 'fail' ? <CircularProgress size={14} /> : 'Fail'}
        </Button>
      )}
    </ActionDialog>
  );
}

function CheckButtons({ check, onChanged, canWrite }) {
  const notify = useNotify();
  const [doing, setDoing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!canWrite) return null;
  const retest = async () => {
    setBusy(true);
    try {
      const next = await qualityCheckService.retest(check.id);
      notify.success(`${next.name} to do.`);
      onChanged(next);
    } catch (err) {
      notify.error(errorText(err, 'Could not test again.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {check.quality_state === 'none' && (
        <Button size="small" variant="contained" onClick={() => setDoing(true)} sx={{ textTransform: 'none' }}>Do the Check</Button>
      )}
      {check.quality_state === 'fail' && !check.retested && (
        <Button size="small" variant="outlined" disabled={busy} onClick={retest} sx={{ textTransform: 'none' }}>Retest</Button>
      )}
      {doing && <CheckDialog check={check} onClose={() => setDoing(false)}
        onDone={(saved) => { setDoing(false); notify.success(`${saved.name}: ${CHECK_STATES[saved.quality_state]?.label}.`); onChanged(saved); }} />}
    </>
  );
}

// ---------------------------------------------------------------- panel on a document
/** The checks of a manufacturing order or a receipt, with their buttons (params: production_id or picking_id). */
export function QualityChecksPanel({ params, onChanged = () => {} }) {
  const { can } = useAuth();
  const [checks, setChecks] = useState(null);
  const [error, setError] = useState(null);
  const key = JSON.stringify(params);
  const load = useCallback(() => {
    qualityCheckService.list(JSON.parse(key)).then(setChecks)
      .catch((err) => setError(errorText(err, 'The quality checks could not be loaded.')));
  }, [key]);
  useEffect(load, [load]);
  if (error) return <Alert severity="error" sx={smallSx}>{error}</Alert>;
  if (!checks) return <CircularProgress size={18} />;
  if (!checks.length) {
    return <Typography sx={{ ...smallSx, color: 'text.secondary' }}>No quality checks: no control point applies.</Typography>;
  }
  const changed = () => { load(); onChanged(); };
  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          {['Check', 'Title', 'Where', 'Type', 'Quantity', 'Status', 'Result', ''].map((h) => <TableCell key={h} sx={headCellSx}>{h}</TableCell>)}
        </TableRow>
      </TableHead>
      <TableBody>
        {checks.map((c) => (
          <TableRow key={c.id}>
            <TableCell sx={cellSx}>{c.name}</TableCell>
            <TableCell sx={cellSx}>{c.title}{c.blocking && <Chip size="small" color="warning" label="Blocking" sx={{ ml: 1, height: 22, fontSize: 'var(--font-xs)' }} />}</TableCell>
            <TableCell sx={cellSx}>{c.workorder_name || labelOf(TRIGGERS, c.trigger)}</TableCell>
            <TableCell sx={cellSx}>{labelOf(TEST_TYPES, c.test_type)}{c.test_type === 'measure' ? ` ${toleranceText(c)}` : ''}</TableCell>
            <TableCell sx={cellSx}>{fmtQty(c.quantity)}</TableCell>
            <TableCell sx={cellSx}><StateChip check={c} /></TableCell>
            <TableCell sx={cellSx}>{resultText(c)}</TableCell>
            <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>
              <Stack direction="row" spacing={1}><CheckButtons check={c} onChanged={changed} canWrite={can('quality_check', 'write')} /></Stack>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function resultText(c) {
  const parts = [];
  if (c.measure != null && c.measure !== '') parts.push(`${Number(c.measure)}${c.norm_unit ? ` ${c.norm_unit}` : ''}`);
  if (c.quality_state === 'fail') {
    parts.push(`${fmtQty(c.qty_failed)} rejected`);
    if (c.on_failure && c.on_failure !== 'none') parts.push(labelOf(FAILURES, c.on_failure));
  }
  if (c.rework_workorder_name) parts.push(c.rework_workorder_name);
  if (c.scrap_names?.length) parts.push(`Scrap ${c.scrap_names.join(', ')}`);
  if (c.scrap_pending) parts.push('scrapped once in stock');
  if (c.retested) parts.push('retested');
  return parts.join(' · ');
}

// ---------------------------------------------------------------- Quality Checks
export function QualityChecks() {
  const companyDomain = useCompanyDomain();
  const [filter, setFilter] = useState(() => qualityCheckFilter.get()); // { picking_id | production_id, label }
  useEffect(() => () => qualityCheckFilter.clear(), []);
  const docDomain = filter?.picking_id ? [['picking_id', '=', filter.picking_id]]
    : (filter?.production_id ? [['production_id', '=', filter.production_id]] : []);
  const server = { model: 'quality_check', domain: [...companyDomain, ...docDomain],
    sortFields: { state_label: 'quality_state', date_label: 'date_done', product_name: 'product_id' } };
  return (
    <>
      {filter?.label && (
        <Box sx={{ px: 2, pt: 1 }}>
          <Chip size="small" label={`Quality checks of ${filter.label}`} onDelete={() => { qualityCheckFilter.clear(); setFilter(null); }} />
        </Box>
      )}
      <SimpleScreen
        title="Quality Checks" breadcrumb="Quality Checks" section="Quality" afterChange={() => {}} server={server}
        listConfig={{
          title: 'Quality Checks', registryModel: 'quality_check', primaryKey: 'id',
          subtitle: 'Created by the control points when a receipt or a manufacturing order is confirmed',
          columns: [
            { field: 'name', headerName: 'Reference', width: 120, sortable: true },
            { field: 'title', headerName: 'Title', flex: 1.2 },
            { field: 'trigger_label', headerName: 'Control', width: 150 },
            { field: 'product_name', headerName: 'Product', flex: 1, sortable: true },
            { field: 'document', headerName: 'Document', flex: 1.2 },
            { field: 'quantity_label', headerName: 'Quantity', width: 90 },
            { field: 'state_label', headerName: 'Status', width: 100, sortable: true },
            { field: 'date_label', headerName: 'Done', width: 150, sortable: true },
          ],
        }}
        formConfig={() => ({
          title: 'Quality Checks', registryModel: 'quality_check', primaryKey: 'id',
          formFields: [
            { name: 'name', label: 'Reference', type: 'text', readOnly: true, cols: 4 },
            { name: 'state_label', label: 'Status', type: 'text', readOnly: true, cols: 4 },
            { name: 'title', label: 'Title', type: 'text', readOnly: true, cols: 2 },
            { name: 'trigger_label', label: 'Control', type: 'text', readOnly: true, cols: 4 },
            { name: 'type_label', label: 'Test', type: 'text', readOnly: true, cols: 4 },
            { name: 'product_name', label: 'Product', type: 'text', readOnly: true, cols: 2 },
            { name: 'document', label: 'Document', type: 'text', readOnly: true, cols: 2 },
            { name: 'quantity_label', label: 'Quantity', type: 'text', readOnly: true, cols: 4 },
            { name: 'result', label: 'Result', type: 'text', readOnly: true, cols: 4 },
            { name: 'user_name', label: 'Checked by', type: 'text', readOnly: true, cols: 4 },
            { name: 'date_label', label: 'Done on', type: 'text', readOnly: true, cols: 4 },
            { name: 'note', label: 'Notes', type: 'textarea', rows: 2, cols: 1 },
          ],
        })}
        decorate={(c) => ({
          ...c,
          product_name: c.product_id__display || c.product_name || '',
          trigger_label: labelOf(TRIGGERS, c.trigger),
          type_label: `${labelOf(TEST_TYPES, c.test_type)}${c.test_type === 'measure' && toleranceText(c) ? ` ${toleranceText(c)}` : ''}`,
          document: documentOf(c) || c.picking_id__display || c.production_id__display || '',
          quantity_label: fmtQty(c.quantity),
          state_label: (CHECK_STATES[c.quality_state] || CHECK_STATES.none).label,
          date_label: formatDateTime(c.date_done, ''),
          result: resultText(c),
        })}
        fetchRecord={qualityCheckService.getById}
        toPayload={(form) => ({ note: form.note || null })}
        update={(id, body) => qualityCheckService.note(id, body.note)}
        formExtras={({ record, setRecord }) => ({
          actions: <Stack direction="row" spacing={1}><CheckActions record={record} setRecord={setRecord} /></Stack>,
          panel: record.instructions ? (
            <Alert severity="info" sx={{ mt: 2, ...smallSx, whiteSpace: 'pre-wrap' }}>{record.instructions}</Alert>
          ) : null,
        })}
      />
    </>
  );
}

function CheckActions({ record, setRecord }) {
  const { can } = useAuth();
  return <CheckButtons check={record} canWrite={can('quality_check', 'write')}
    onChanged={(saved) => qualityCheckService.getById(saved.retest_of_id === record.id ? record.id : saved.id).then(setRecord)} />;
}

// ---------------------------------------------------------------- Control Points
export function QualityPoints() {
  const companyDomain = useCompanyDomain();
  return (
    <SimpleScreen
      title="Control Points" breadcrumb="Control Points" section="Quality" afterChange={() => {}}
      server={{ model: 'quality_point', domain: companyDomain, sortFields: { trigger_label: 'trigger' } }}
      listConfig={{
        title: 'Control Points', registryModel: 'quality_point', primaryKey: 'id', createButtonText: 'New',
        subtitle: 'What to check on incoming goods, at an operation or before the products are made, and what a failure does',
        columns: [
          { field: 'name', headerName: 'Reference', width: 120, sortable: true },
          { field: 'title', headerName: 'Title', flex: 1.4, sortable: true },
          { field: 'trigger_label', headerName: 'Control', width: 170, sortable: true },
          { field: 'scope', headerName: 'Applies to', flex: 1.2 },
          { field: 'type_label', headerName: 'Test', width: 160 },
          { field: 'failure_label', headerName: 'On Failure', width: 110 },
        ],
      }}
      formConfig={(existing) => {
        const isMeasure = (f) => f.test_type !== 'measure';
        const typeDomain = (code) => [['code', '=', code], ...companyDomain];
        return {
          title: 'Control Points', registryModel: 'quality_point', primaryKey: 'id',
          formFields: [
            ...(existing ? [{ name: 'name', label: 'Reference', type: 'text', readOnly: true, cols: 4 }] : []),
            { name: 'title', label: 'Title', type: 'text', required: true, cols: 2 },
            { name: 'trigger', label: 'Control', type: 'selection', options: TRIGGERS, required: true, cols: 4,
              default: 'receipt' },
            { name: 'test_type', label: 'Test', type: 'selection', options: TEST_TYPES, required: true, cols: 4,
              default: 'pass_fail' },
            { name: 'on_failure', label: 'On Failure', type: 'selection', options: FAILURES, cols: 4, default: 'none',
              invisible: (f) => f.test_type === 'instructions' || f.trigger === 'receipt' },
            { name: 'on_failure_receipt', label: 'On Failure', type: 'selection', options: failuresFor('receipt'), cols: 4,
              default: 'none',
              invisible: (f) => f.test_type === 'instructions' || f.trigger !== 'receipt' },
            { name: 'sequence', label: 'Sequence', type: 'number', cols: 4, default: 10 },
            { name: 'product_id', label: 'Product (empty: all)', type: 'many2one', relation: { model: 'product' }, cols: 2 },
            { name: 'categ_id', label: 'Product Category (empty: all)', type: 'many2one', relation: { model: 'product_category' }, cols: 2 },
            { name: 'operation_id', label: 'Operation', type: 'many2one', cols: 2,
              relation: { model: 'mrp_operation', domain: companyDomain }, invisible: (f) => f.trigger !== 'operation' },
            { name: 'picking_type_id', label: 'Receipt Type (empty: all)', type: 'many2one', cols: 2,
              relation: { model: 'stock_picking_type', domain: typeDomain('incoming') }, invisible: (f) => f.trigger !== 'receipt' },
            { name: 'production_type_id', label: 'Manufacturing Type (empty: all)', type: 'many2one', cols: 2,
              relation: { model: 'stock_picking_type', domain: typeDomain('mrp_operation') },
              invisible: (f) => f.trigger !== 'production' },
            { name: 'norm', label: 'Norm', type: 'number', cols: 4, invisible: isMeasure },
            { name: 'norm_unit', label: 'Unit', type: 'text', cols: 4, invisible: isMeasure },
            { name: 'tolerance_min', label: 'Tolerance from', type: 'number', cols: 4, invisible: isMeasure },
            { name: 'tolerance_max', label: 'Tolerance to', type: 'number', cols: 4, invisible: isMeasure },
            { name: 'instructions', label: 'Instructions', type: 'textarea', rows: 3, cols: 1 },
          ],
        };
      }}
      decorate={(p) => ({
        ...p,
        trigger: p.trigger || 'receipt',
        test_type: p.test_type || 'pass_fail',
        on_failure_receipt: p.on_failure || 'none',
        production_type_id: p.trigger === 'production' ? p.picking_type_id : null,
        trigger_label: labelOf(TRIGGERS, p.trigger),
        type_label: `${labelOf(TEST_TYPES, p.test_type)}${p.test_type === 'measure' ? ` ${toleranceText(p)}` : ''}`,
        failure_label: labelOf(FAILURES, p.on_failure),
        scope: [p.product_id__display || p.product_name, p.categ_id__display, p.operation_id__display || p.operation_name,
          p.picking_type_id__display].filter(Boolean).join(' · ') || 'All products',
      })}
      fetchRecord={qualityPointService.getById}
      toPayload={(form) => pointPayload(form)}
      create={qualityPointService.create}
      update={qualityPointService.update}
      remove={qualityPointService.delete}
    />
  );
}
