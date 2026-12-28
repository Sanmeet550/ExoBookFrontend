import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Stack, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField, Typography } from '@mui/material';
import { LineEditor } from '../common';
import { SimpleScreen } from '../inventory/StockConfiguration';
import { ActionDialog } from '../inventory/Valuation';
import { actionSx, cellSx, errorText, fmtQty, headCellSx } from '../inventory/stockShared';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { bomService, calendarService, operationService, routingService, workcenterService } from '../../services/resources/mrpService';
import {
  BOM_TYPES, CONSUMPTION, DAYS, READY_TO_PRODUCE, TIME_MODES, bomPayload, calendarPayload, flattenStructure,
  WORKCENTER_NUMBERS, formatMinutes, labelOf, routingPayload, trimFields, workcenterPayload,
} from './mrpShared';

/**
 * Manufacturing > Products: Bills of Materials, Routings, Work Centers, Operations; Configuration: Working Calendars.
 * One SimpleScreen each (list from the generic search, form from field definitions); lines are edited with the shared
 * LineEditor. Backend: api/mrp.py (MANUFACTURING.md).
 */
const SECTION = 'Manufacturing';
const noop = () => {};

/** Lists of the active company only (superusers see every company in the generic search). */
function useCompanyServer(model, extra = {}) {
  const { activeCompanyId } = useCompany();
  return {
    model, ...extra,
    domain: [['active', '=', true], ...(activeCompanyId ? [['company_id', '=', Number(activeCompanyId)]] : []), ...(extra.domain || [])],
  };
}

const lineField = (name, label, render) => ({ name, label, type: 'custom', cols: 1, render });
const products = [['product_type', '!=', 'service']];

// ---------------------------------------------------------------- work centers
export function WorkCenters() {
  const server = useCompanyServer('mrp_workcenter', { sortFields: { calendar_name: 'calendar_id' } });
  return (
    <SimpleScreen
      title="Work Centers" breadcrumb="Work Centers" section={SECTION} afterChange={noop} server={server}
      listConfig={{
        title: 'Work Centers', registryModel: 'mrp_workcenter', primaryKey: 'id', createButtonText: 'New Work Center',
        subtitle: 'Where operations are done: capacity, efficiency, time and costs',
        columns: [
          { field: 'code', headerName: 'Code', width: 100, sortable: true },
          { field: 'name', headerName: 'Work Center', flex: 1, sortable: true },
          { field: 'capacity', headerName: 'Capacity', width: 100 },
          { field: 'time_efficiency', headerName: 'Efficiency %', width: 110 },
          { field: 'cost_per_hour', headerName: 'Cost / Hour', width: 110 },
          { field: 'calendar_name', headerName: 'Working Hours', flex: 0.8 },
        ],
      }}
      formConfig={() => ({
        title: 'Work Centers', registryModel: 'mrp_workcenter', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Work Center', type: 'text', required: true, cols: 2 },
          { name: 'code', label: 'Code', type: 'text', cols: 4 },
          { name: 'calendar_id', label: 'Working Hours', type: 'many2one', relation: { model: 'resource_calendar' }, cols: 4 },
          { name: 'section_production', label: 'Production Information', type: 'section', cols: 1 },
          { name: 'capacity', label: 'Capacity (units in parallel)', type: 'number', default: 1, cols: 4 },
          { name: 'time_efficiency', label: 'Time Efficiency %', type: 'number', default: 100, cols: 4 },
          { name: 'oee_target', label: 'OEE Target %', type: 'number', default: 90, cols: 4 },
          { name: 'setup_minutes', label: 'Setup Time (min)', type: 'number', default: 0, cols: 4 },
          { name: 'cleanup_minutes', label: 'Cleanup Time (min)', type: 'number', default: 0, cols: 4 },
          { name: 'section_costing', label: 'Costing', type: 'section', cols: 1 },
          { name: 'cost_per_hour', label: 'Cost per Hour (machine, overhead)', type: 'number', default: 0, cols: 4 },
          { name: 'employee_cost_per_hour', label: 'Labour Cost per Hour', type: 'number', default: 0, cols: 4 },
          { name: 'cost_per_cycle', label: 'Cost per Cycle', type: 'number', default: 0, cols: 4 },
          { name: 'alternative_ids', label: 'Alternative Work Centers', type: 'many2many', relation: { model: 'mrp_workcenter' }, cols: 1 },
          { name: 'note', label: 'Description', type: 'textarea', rows: 2, cols: 1 },
        ],
      })}
      decorate={(w) => ({ ...trimFields(w, WORKCENTER_NUMBERS), calendar_name: w.calendar_id__display || '' })}
      fetchRecord={workcenterService.getById}
      toPayload={workcenterPayload}
      create={workcenterService.create}
      update={workcenterService.update}
      remove={workcenterService.delete}
    />
  );
}

// ---------------------------------------------------------------- routings
export function Routings() {
  const server = useCompanyServer('mrp_routing');
  return (
    <SimpleScreen
      title="Routings" breadcrumb="Routings" section={SECTION} afterChange={noop} server={server}
      listConfig={{
        title: 'Routings', registryModel: 'mrp_routing', primaryKey: 'id', createButtonText: 'New Routing',
        subtitle: 'Sequences of operations: Cutting → Drilling → Assembly → Inspection',
        columns: [
          { field: 'name', headerName: 'Routing', flex: 1, sortable: true },
          { field: 'code', headerName: 'Code', width: 120, sortable: true },
          { field: 'note', headerName: 'Description', flex: 1.5 },
        ],
      }}
      formConfig={() => ({
        title: 'Routings', registryModel: 'mrp_routing', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Routing', type: 'text', required: true, cols: 2 },
          { name: 'code', label: 'Code', type: 'text', cols: 4 },
          { name: 'note', label: 'Description', type: 'textarea', rows: 2, cols: 1 },
          lineField('operation_ids', 'Operations', ({ value, onChange }) => (
            <Box>
              <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mb: 0.5 }}>Operations</Typography>
              <LineEditor
                lines={value || []}
                onChange={(lines) => onChange('operation_ids', lines)}
                addLabel="Add an operation"
                empty="No operations yet: add the steps in their order."
                newLine={() => ({ sequence: ((value || []).length + 1) * 10, time_mode: 'manual', duration_minutes: '0' })}
                columns={[
                  { name: 'sequence', label: 'Seq.', type: 'number', width: 70 },
                  { name: 'name', label: 'Operation', type: 'text' },
                  { name: 'workcenter_id', label: 'Work Center', type: 'many2one', model: 'mrp_workcenter', width: 200 },
                  { name: 'duration_minutes', label: 'Min / Cycle', type: 'number', width: 90 },
                  { name: 'setup_minutes', label: 'Setup (min)', type: 'number', width: 90 },
                  { name: 'time_mode', label: 'Duration', type: 'selection', options: TIME_MODES, width: 170 },
                  { name: 'instructions', label: 'Instructions', type: 'text' },
                ]}
              />
              <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary', mt: 0.5 }}>
                Operations run in sequence. Dependencies between operations (an operation waiting for several others)
                are set in Manufacturing › Operations.
              </Typography>
            </Box>
          )),
        ],
      })}
      decorate={(r) => ({ ...r, operation_ids: (r.operation_ids || []).map((o) => trimFields(o, ['duration_minutes', 'setup_minutes'])) })}
      fetchRecord={routingService.getById}
      toPayload={routingPayload}
      create={routingService.create}
      update={routingService.update}
      remove={routingService.delete}
    />
  );
}

// ---------------------------------------------------------------- operations
export function Operations() {
  const server = useCompanyServer('mrp_operation', { sortFields: { routing_name: 'routing_id', workcenter_name: 'workcenter_id' } });
  return (
    <SimpleScreen
      title="Operations" breadcrumb="Operations" section={SECTION} afterChange={noop} server={server}
      listConfig={{
        title: 'Operations', registryModel: 'mrp_operation', primaryKey: 'id', createButtonText: 'New Operation',
        subtitle: 'Every operation of every routing',
        columns: [
          { field: 'routing_name', headerName: 'Routing', flex: 1, sortable: true },
          { field: 'sequence', headerName: 'Seq.', width: 70, sortable: true },
          { field: 'name', headerName: 'Operation', flex: 1, sortable: true },
          { field: 'workcenter_name', headerName: 'Work Center', flex: 1, sortable: true },
          { field: 'duration_label', headerName: 'Duration / Cycle', width: 130 },
        ],
      }}
      formConfig={(existing, record) => ({
        title: 'Operations', registryModel: 'mrp_operation', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Operation', type: 'text', required: true, cols: 2 },
          existing
            ? { name: 'routing_name', label: 'Routing', type: 'text', readOnly: true, cols: 4 }
            : { name: 'routing_id', label: 'Routing', type: 'many2one', relation: { model: 'mrp_routing' }, required: true, cols: 4 },
          { name: 'sequence', label: 'Sequence', type: 'number', default: 10, cols: 4 },
          { name: 'workcenter_id', label: 'Work Center', type: 'many2one', relation: { model: 'mrp_workcenter' }, required: true, cols: 2 },
          { name: 'time_mode', label: 'Duration Computation', type: 'selection', options: TIME_MODES, default: 'manual', cols: 4 },
          { name: 'time_mode_batch', label: 'Based on last (work orders)', type: 'number', default: 10, cols: 4,
            invisible: (f) => f.time_mode !== 'auto' },
          { name: 'duration_minutes', label: 'Default Duration per Cycle (min)', type: 'number', default: 0, cols: 4 },
          { name: 'setup_minutes', label: 'Setup Time (min, empty: the work center\'s)', type: 'number', cols: 4 },
          {
            name: 'blocked_by_ids', label: 'Blocked By (operations to finish first)', type: 'many2many', cols: 1,
            relation: { model: 'mrp_operation', domain: record?.id ? [['id', '!=', record.id]] : [] },
            depends_on: { field: 'routing_id', filter_field: 'routing_id' },
          },
          { name: 'instructions', label: 'Instructions', type: 'textarea', rows: 3, cols: 1 },
        ],
      })}
      decorate={(o) => ({
        ...trimFields(o, ['duration_minutes', 'setup_minutes']), routing_name: o.routing_id__display || o.routing_name || '',
        workcenter_name: o.workcenter_id__display || o.workcenter_name || '',
        duration_label: formatMinutes(o.duration_minutes),
      })}
      fetchRecord={operationService.getById}
      toPayload={(form, existing) => {
        const payload = {
          name: form.name?.trim(), sequence: form.sequence === '' ? 10 : Number(form.sequence),
          workcenter_id: Number(form.workcenter_id), time_mode: form.time_mode || 'manual',
          duration_minutes: String(form.duration_minutes || 0),
          setup_minutes: form.setup_minutes === '' || form.setup_minutes == null ? null : String(form.setup_minutes),
          instructions: form.instructions?.trim() || null, blocked_by_ids: (form.blocked_by_ids || []).map(Number),
          ...(form.time_mode === 'auto' && form.time_mode_batch ? { time_mode_batch: Number(form.time_mode_batch) } : {}),
        };
        return existing ? payload : { ...payload, routing_id: Number(form.routing_id) };
      }}
      create={operationService.create}
      update={operationService.update}
      remove={operationService.delete}
    />
  );
}

// ---------------------------------------------------------------- working calendars
export function WorkingCalendars() {
  const { activeCompanyId } = useCompany();
  const server = {
    model: 'resource_calendar',
    domain: [['active', '=', true], ...(activeCompanyId ? ['|', ['company_id', '=', false], ['company_id', '=', Number(activeCompanyId)]] : [])],
  };
  return (
    <SimpleScreen
      title="Working Calendars" breadcrumb="Working Calendars" section={SECTION} afterChange={noop} server={server}
      listConfig={{
        title: 'Working Calendars', registryModel: 'resource_calendar', primaryKey: 'id', createButtonText: 'New Calendar',
        subtitle: 'Working hours of the work centers',
        columns: [
          { field: 'name', headerName: 'Calendar', flex: 1, sortable: true },
          { field: 'tz', headerName: 'Time Zone', width: 160 },
          { field: 'hours_per_day', headerName: 'Hours / Day', width: 110 },
        ],
      }}
      formConfig={() => ({
        title: 'Working Calendars', registryModel: 'resource_calendar', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Calendar', type: 'text', required: true, cols: 2 },
          { name: 'tz', label: 'Time Zone (e.g. Asia/Kolkata)', type: 'text', default: 'UTC', cols: 4 },
          { name: 'hours_per_day', label: 'Average Hours per Day', type: 'number', default: 8, cols: 4 },
          lineField('attendance_ids', 'Working Hours', ({ value, onChange }) => (
            <Box>
              <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mb: 0.5 }}>Working Hours</Typography>
              <LineEditor
                lines={value || []}
                onChange={(lines) => onChange('attendance_ids', lines)}
                addLabel="Add working hours"
                newLine={() => ({ dayofweek: 0, hour_from: '8', hour_to: '17' })}
                columns={[
                  { name: 'dayofweek', label: 'Day', type: 'selection', options: DAYS, width: 160 },
                  { name: 'hour_from', label: 'From (hour)', type: 'number', width: 110, min: 0, step: 0.25 },
                  { name: 'hour_to', label: 'To (hour)', type: 'number', width: 110, min: 0, step: 0.25 },
                  { name: 'name', label: 'Label', type: 'text' },
                ]}
              />
            </Box>
          )),
          { name: 'note', label: 'Notes', type: 'textarea', rows: 2, cols: 1 },
        ],
      })}
      decorate={(c) => ({
        ...trimFields(c, ['hours_per_day']),
        attendance_ids: (c.attendance_ids || []).map((a) => trimFields(a, ['hour_from', 'hour_to'])),
      })}
      fetchRecord={calendarService.getById}
      toPayload={calendarPayload}
      create={calendarService.create}
      update={calendarService.update}
      remove={calendarService.delete}
    />
  );
}

// ---------------------------------------------------------------- bills of materials
function BomStructure({ bom }) {
  const [quantity, setQuantity] = useState(String(trimFields(bom, ['product_qty']).product_qty || '1'));
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const load = async (qty = quantity) => {
    setLoading(true);
    setError(null);
    try {
      setReport(await bomService.structure(bom.id, { quantity: qty }));
    } catch (err) {
      setError(errorText(err, 'The structure could not be computed.'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(String(bom.product_qty || '1')); }, [bom.id, bom.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = (v) => Number(v || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <TextField size="small" type="number" label="Quantity" value={quantity} onChange={(e) => setQuantity(e.target.value)}
          sx={{ width: 140 }} inputProps={{ min: 0, step: 'any' }} />
        <Button size="small" variant="outlined" sx={actionSx} onClick={() => load()} disabled={loading}>Compute</Button>
        {loading && <CircularProgress size={14} />}
      </Stack>
      {error && <Alert severity="error" sx={{ fontSize: 'var(--font-base)', mb: 1 }}>{error}</Alert>}
      {report && (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={headCellSx}>Product / Operation</TableCell>
              <TableCell sx={headCellSx} align="right">Quantity</TableCell>
              <TableCell sx={headCellSx}>Unit</TableCell>
              <TableCell sx={headCellSx} align="right">Unit Cost</TableCell>
              <TableCell sx={headCellSx} align="right">Total Cost</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {flattenStructure(report).map((row, index) => (
              <TableRow key={index}>
                <TableCell sx={{ ...cellSx, pl: 1 + row.depth * 2.5 }}>
                  {row.kind === 'operation'
                    ? <Typography component="span" sx={{ fontSize: 'var(--font-base)', color: 'text.secondary' }}>⚙ {row.name} · {row.workcenter}</Typography>
                    : <>{row.product_name}{row.bom_type && <Chip size="small" label={row.bom_type === 'phantom' ? 'Kit' : 'BOM'} sx={{ ml: 1, height: 22, fontSize: 'var(--font-xs)' }} />}</>}
                </TableCell>
                <TableCell sx={cellSx} align="right">{row.kind === 'operation' ? formatMinutes(row.minutes) : fmtQty(row.quantity)}</TableCell>
                <TableCell sx={cellSx}>{row.kind === 'operation' ? '' : row.uom_name}</TableCell>
                <TableCell sx={cellSx} align="right">{row.kind === 'operation' ? '' : money(row.unit_cost)}</TableCell>
                <TableCell sx={cellSx} align="right">{money(row.kind === 'operation' ? row.cost : row.total_cost)}</TableCell>
              </TableRow>
            ))}
            {[['Material cost', report.material_cost], ['Operation cost', report.operation_cost], ['Total cost', report.total_cost],
              [`Unit cost (per ${report.uom_name}${Number(report.byproduct_share) ? `, after ${fmtQty(report.byproduct_share)} % to by-products` : ''})`, report.unit_cost]]
              .map(([label, value]) => (
                <TableRow key={label}>
                  <TableCell sx={{ ...cellSx, fontWeight: 600 }} colSpan={4} align="right">{label}</TableCell>
                  <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{money(value)}</TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      )}
    </Box>
  );
}

function BomRevisions({ bom, onOpen }) {
  const [rows, setRows] = useState([]);
  useEffect(() => { bomService.revisions(bom.id).then(setRows).catch(() => setRows([])); }, [bom.id, bom.updated_at]);
  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          {['Version', 'Reference', 'Status', 'Note', 'Created'].map((h) => <TableCell key={h} sx={headCellSx}>{h}</TableCell>)}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id} hover sx={{ cursor: r.id === bom.id ? 'default' : 'pointer' }} onClick={() => r.id !== bom.id && onOpen(r)}>
            <TableCell sx={cellSx}>v{r.version}{r.id === bom.id ? ' (this one)' : ''}</TableCell>
            <TableCell sx={cellSx}>{r.code}</TableCell>
            <TableCell sx={cellSx}>{r.active ? 'Active' : 'Archived'}</TableCell>
            <TableCell sx={cellSx}>{r.revision_note || ''}</TableCell>
            <TableCell sx={cellSx}>{String(r.created_at || '').slice(0, 10)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BomPanel({ bom, setRecord }) {
  const [tab, setTab] = useState(0);
  return (
    <Box sx={{ mt: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 2 }}>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ minHeight: 44, mb: 1, '& .MuiTab-root': { minHeight: 44, fontSize: 'var(--font-base)', textTransform: 'none' } }}>
        <Tab label="Structure & Cost" />
        <Tab label="Revisions" />
      </Tabs>
      {tab === 0 ? <BomStructure bom={bom} /> : <BomRevisions bom={bom} onOpen={setRecord} />}
    </Box>
  );
}

function NewRevisionButton({ bom, setRecord }) {
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!bom.active) return <Chip size="small" label={`Archived revision v${bom.version}`} sx={{ fontSize: 'var(--font-sm)' }} />;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const revision = await bomService.newRevision(bom.id, note);
      notify.success(`Revision ${revision.version} created; version ${bom.version} is archived.`);
      setOpen(false);
      setRecord(revision);
    } catch (err) {
      setError(errorText(err, 'The revision could not be created.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Chip size="small" label={`v${bom.version}`} sx={{ fontSize: 'var(--font-sm)', mr: 1 }} />
      <Button size="small" variant="outlined" sx={actionSx} onClick={() => setOpen(true)}>New Revision</Button>
      {open && (
        <ActionDialog open title="New Revision" onClose={() => setOpen(false)} onSubmit={submit} busy={busy} error={error}
          submitLabel="Create Revision">
          <Typography sx={{ fontSize: 'var(--font-base)' }}>
            A copy of this bill of materials becomes version {bom.version + 1}; this version is archived and kept for the history.
          </Typography>
          <TextField size="small" label="What changes (optional)" value={note} onChange={(e) => setNote(e.target.value)} multiline minRows={2} />
        </ActionDialog>
      )}
    </>
  );
}

const bomLineColumns = (formData, extra) => [
  { name: 'product_id', label: 'Product', type: 'many2one', model: 'product', domain: products, width: '30%' },
  { name: 'product_qty', label: 'Quantity', type: 'number', width: 110, min: 0 },
  { name: 'product_uom_id', label: 'Unit', type: 'many2one', model: 'uom', width: 130 },
  {
    name: 'operation_id', label: 'Operation', type: 'many2one', model: 'mrp_operation', width: 180,
    domain: () => [['routing_id', '=', Number(formData.routing_id) || 0]], readOnly: () => !formData.routing_id,
  },
  ...extra,
];

export function BillsOfMaterials() {
  const server = useCompanyServer('mrp_bom', { sortFields: { product_name: 'product_id', type_label: 'type' } });
  return (
    <SimpleScreen
      title="Bills of Materials" breadcrumb="Bills of Materials" section={SECTION} afterChange={noop} server={server}
      listConfig={{
        title: 'Bills of Materials', registryModel: 'mrp_bom', primaryKey: 'id', createButtonText: 'New BOM',
        subtitle: 'Components, by-products and operations of each manufactured product',
        columns: [
          { field: 'product_name', headerName: 'Product', flex: 1.4, sortable: true },
          { field: 'code', headerName: 'Reference', width: 130, sortable: true },
          { field: 'version_label', headerName: 'Version', width: 80 },
          { field: 'type_label', headerName: 'BOM Type', width: 170, sortable: true },
          { field: 'product_qty', headerName: 'Quantity', width: 100 },
          { field: 'routing_name', headerName: 'Routing', flex: 1 },
          { field: 'sequence', headerName: 'Priority', width: 80, sortable: true },
        ],
      }}
      formConfig={() => ({
        title: 'Bills of Materials', registryModel: 'mrp_bom', primaryKey: 'id',
        formFields: [
          { name: 'product_id', label: 'Product', type: 'many2one', relation: { model: 'product', domain: products }, required: true, cols: 2 },
          { name: 'code', label: 'Reference (empty: numbered)', type: 'text', cols: 4 },
          { name: 'sequence', label: 'Priority (lowest = default BOM)', type: 'number', default: 10, cols: 4 },
          { name: 'product_qty', label: 'Quantity', type: 'number', default: 1, cols: 4 },
          { name: 'product_uom_id', label: 'Unit (empty: production unit)', type: 'many2one', relation: { model: 'uom' }, cols: 4 },
          { name: 'type', label: 'BOM Type', type: 'selection', options: BOM_TYPES, default: 'normal', cols: 2 },
          { name: 'subcontractor_ids', label: 'Subcontractors', type: 'many2many', relation: { model: 'partner', domain: [['is_vendor', '=', true]] }, cols: 1,
            invisible: (f) => f.type !== 'subcontract' },
          { name: 'routing_id', label: 'Routing', type: 'many2one', relation: { model: 'mrp_routing' }, cols: 2,
            invisible: (f) => f.type === 'phantom' },
          lineField('line_ids', 'Components', ({ value, formData, onChange }) => (
            <Box>
              <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mb: 0.5 }}>Components</Typography>
              <LineEditor
                lines={value || []}
                onChange={(lines) => onChange('line_ids', lines)}
                addLabel="Add a component"
                empty="No components yet."
                newLine={() => ({ product_qty: '1', manual_consumption: false })}
                onPick={(line, column) => (column.name === 'product_id' ? { product_uom_id: null, product_uom_id__label: '' } : {})}
                columns={bomLineColumns(formData, [
                  { name: 'scrap_allowance', label: 'Scrap %', type: 'number', width: 90, min: 0 },
                  { name: 'manual_consumption', label: 'Manual', type: 'checkbox', width: 70 },
                ])}
              />
            </Box>
          )),
          lineField('byproduct_ids', 'By-products', ({ value, formData, onChange }) => (
            <Box sx={{ display: formData.type === 'phantom' ? 'none' : 'block' }}>
              <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mb: 0.5 }}>By-products</Typography>
              <LineEditor
                lines={value || []}
                onChange={(lines) => onChange('byproduct_ids', lines)}
                addLabel="Add a by-product"
                empty="No by-products."
                newLine={() => ({ product_qty: '1', cost_share: '0' })}
                onPick={(line, column) => (column.name === 'product_id' ? { product_uom_id: null, product_uom_id__label: '' } : {})}
                columns={bomLineColumns(formData, [{ name: 'cost_share', label: 'Cost Share %', type: 'number', width: 110, min: 0 }])}
              />
            </Box>
          )),
          { name: 'section_misc', label: 'Miscellaneous', type: 'section', cols: 1 },
          { name: 'consumption', label: 'Flexible Consumption', type: 'selection', options: CONSUMPTION, default: 'warning', cols: 3 },
          { name: 'ready_to_produce', label: 'Manufacturing Readiness', type: 'selection', options: READY_TO_PRODUCE, default: 'asap', cols: 3 },
          { name: 'scrap_allowance', label: 'Scrap Allowance % (all components)', type: 'number', default: 0, cols: 3 },
          { name: 'instructions', label: 'Manufacturing Instructions', type: 'textarea', rows: 3, cols: 1 },
        ],
      })}
      decorate={(b) => ({
        ...trimFields(b, ['product_qty', 'scrap_allowance']),
        product_name: b.product_id__display || b.product_name || '',
        routing_name: b.routing_id__display || '',
        type_label: labelOf(BOM_TYPES, b.type),
        version_label: b.version ? `v${b.version}` : '',
        line_ids: (b.line_ids || []).map((l) => trimFields(l, ['product_qty', 'scrap_allowance'])),
        byproduct_ids: (b.byproduct_ids || []).map((l) => trimFields(l, ['product_qty', 'cost_share'])),
      })}
      fetchRecord={bomService.getById}
      toPayload={(form) => {
        const payload = bomPayload(form);
        if (form.type === 'phantom') { payload.routing_id = null; payload.byproduct_ids = []; }
        return payload;
      }}
      create={bomService.create}
      update={bomService.update}
      remove={bomService.delete}
      formExtras={({ record, setRecord }) => ({
        actions: <NewRevisionButton bom={record} setRecord={setRecord} />,
        panel: <BomPanel bom={record} setRecord={setRecord} />,
      })}
    />
  );
}

