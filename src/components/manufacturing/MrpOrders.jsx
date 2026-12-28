import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, MenuItem, Stack, Tab, Table, TableBody, TableCell,
  TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { EmptyState, PageHeader, WorkflowBar, useWorkflow } from '../common';
import { stateLabel } from '../common/workflowShared';
import { SimpleScreen } from '../inventory/StockConfiguration';
import { ActionDialog } from '../inventory/Valuation';
import { actionSx, cellSx, errorText, fmtQty, headCellSx } from '../inventory/stockShared';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { bomService, lossService, productionService, workcenterService, workorderService } from '../../services/resources/mrpService';
import { formatDateTime, fromDateTimeInputValue, toDateTimeInputValue } from '../../utils/dateTime';
import {
  AVAILABILITY, formatClock, formatMinutes, liveMinutes, parseSerials, plannedConsumption, producePayload, productionPayload,
  timerActions, trimFields,
} from './mrpShared';
import { CostAnalysis } from './MrpCosting';
import { ScrapTab, UnbuildDialog, goToUnbuild } from './MrpUnbuild';
import { openPurchaseOrder, openQualityChecks } from '../../navigation/recordLinks';
import { qualityCheckService } from '../../services/resources/qualityService';
import { QualityChecksPanel } from '../quality/Quality';
import { useAuth } from '../../context/AuthContext';

/**
 * Manufacturing > Operations: Manufacturing Orders, Work Orders, Shop Floor; Configuration: Downtime Reasons.
 * States, labels and the allowed actions come from the server (WorkflowBar, GET /workflow/{model}); the timer
 * buttons call the work order actions (backend services/mrp/workorder.py). MANUFACTURING.md.
 */
const SECTION = 'Manufacturing';
const noop = () => {};
const PRODUCTS = [['product_type', '!=', 'service']];
const PRIORITY = [{ value: '0', label: 'Normal' }, { value: '1', label: 'Urgent' }];

function useCompanyDomain() {
  const { activeCompanyId } = useCompany();
  return activeCompanyId ? [['company_id', '=', Number(activeCompanyId)]] : [];
}

/** Re-renders every second while `active` (live timers). */
function useNow(active) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function useLosses() {
  const [losses, setLosses] = useState([]);
  useEffect(() => {
    lossService.getAll({ manual: true }).then(setLosses).catch(() => setLosses([]));
  }, []);
  return losses;
}

const dateTimeField = (name, label, extra = {}) => ({
  name, label, type: 'custom', cols: 3, ...extra,
  render: ({ value, onChange }) => (
    <TextField fullWidth size="small" type="datetime-local" label={label} value={toDateTimeInputValue(value)}
      onChange={(e) => onChange(name, fromDateTimeInputValue(e.target.value))}
      InputLabelProps={{ shrink: true, sx: { fontSize: 'var(--font-sm)' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
  ),
});

// ---------------------------------------------------------------- the timer of one work order
/**
 * WorkorderControls: Start / Pause / Block / Unblock / Finish / Record Time of a work order, with its live clock.
 * Used on the manufacturing order, the work order form and the shop floor. onChanged(order) after every action.
 */
export function WorkorderControls({ order, productionState, losses, onChanged, large = false }) {
  const notify = useNotify();
  const now = useNow(order.is_running);
  const can = timerActions(order, productionState);
  const [busy, setBusy] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [values, setValues] = useState({});
  const [error, setError] = useState(null);
  const sx = large ? { ...actionSx, height: 44, minWidth: 110, fontSize: 'var(--font-md)' } : actionSx;
  const run = async (name, call) => {
    setBusy(name);
    setError(null);
    try {
      const updated = await call();
      setDialog(null);
      onChanged(updated);
    } catch (err) {
      const text = errorText(err, 'The action failed.');
      if (dialog) setError(text);
      else notify.error(text);
    } finally {
      setBusy(null);
    }
  };
  const open = (name, initial = {}) => { setValues(initial); setError(null); setDialog(name); };
  const button = (name, label, onClick, variant = 'outlined', color = 'primary') => can[name] && (
    <Button key={name} size="small" sx={{ ...sx, whiteSpace: 'nowrap' }} variant={variant} color={color} disabled={Boolean(busy)} onClick={onClick}
      startIcon={busy === name ? <CircularProgress size={12} /> : null}>{label}</Button>
  );
  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
      <Typography sx={{ fontFamily: 'monospace', fontSize: large ? 'var(--font-3xl)' : 'var(--font-base)', minWidth: large ? 110 : 70,
        color: order.is_running ? 'success.main' : order.is_blocked ? 'error.main' : 'text.secondary' }}>
        {formatClock(liveMinutes(order, now))}
      </Typography>
      {order.is_blocked && <Chip size="small" color="error" label="Blocked" sx={{ height: 24, fontSize: 'var(--font-xs)' }} />}
      {button('start', order.is_blocked || Number(order.duration) > 0 ? 'Resume' : 'Start',
        () => run('start', () => workorderService.start(order.id)), 'contained')}
      {button('pause', 'Pause', () => run('pause', () => workorderService.pause(order.id)))}
      {button('block', 'Block', () => open('block', { loss_id: losses[0]?.id || '' }), 'outlined', 'error')}
      {button('unblock', 'Unblock', () => run('unblock', () => workorderService.unblock(order.id)), 'outlined', 'error')}
      {button('finish', 'Finish', () => open('finish', { qty: String(Number(order.qty_production)) }), 'contained', 'success')}
      {button('record', 'Record Time', () => open('record', { minutes: '' }), 'text')}
      {dialog === 'block' && (
        <ActionDialog open title={`Block ${order.name}`} submitLabel="Block" busy={Boolean(busy)} error={error}
          onClose={() => setDialog(null)}
          onSubmit={() => run('block', () => workorderService.block(order.id, Number(values.loss_id), values.description))}>
          <TextField select size="small" label="Reason" value={values.loss_id ?? ''}
            onChange={(e) => setValues((v) => ({ ...v, loss_id: e.target.value }))}>
            {losses.map((l) => <MenuItem key={l.id} value={l.id} sx={{ fontSize: 'var(--font-base)' }}>{l.name}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Note (optional)" value={values.description || ''} multiline minRows={2}
            onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))} />
        </ActionDialog>
      )}
      {dialog === 'finish' && (
        <ActionDialog open title={`Finish ${order.name}`} submitLabel="Finish" busy={Boolean(busy)} error={error}
          onClose={() => setDialog(null)} onSubmit={() => run('finish', () => workorderService.finish(order.id, values.qty))}>
          <Typography sx={{ fontSize: 'var(--font-base)' }}>
            The timer stops; the next operations that wait for this one become ready.
          </Typography>
          <TextField size="small" type="number" label="Quantity produced" value={values.qty}
            inputProps={{ min: 0, step: 'any' }} onChange={(e) => setValues((v) => ({ ...v, qty: e.target.value }))} />
        </ActionDialog>
      )}
      {dialog === 'record' && (
        <ActionDialog open title={`Record time on ${order.name}`} submitLabel="Record" busy={Boolean(busy)} error={error}
          onClose={() => setDialog(null)}
          onSubmit={() => run('record', () => workorderService.record(order.id, values.minutes, values.description))}>
          <TextField size="small" type="number" label="Minutes worked" value={values.minutes} autoFocus
            inputProps={{ min: 0, step: 'any' }} onChange={(e) => setValues((v) => ({ ...v, minutes: e.target.value }))} />
          <TextField size="small" label="Note (optional)" value={values.description || ''}
            onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))} />
        </ActionDialog>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------- manufacturing orders
function WorkordersTab({ production, onChanged }) {
  const flow = useWorkflow('mrp_workorder');
  const losses = useLosses();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    workorderService.list({ production_id: production.id }).then(setOrders)
      .catch((err) => setError(errorText(err, 'The work orders could not be loaded.')));
  }, [production.id]);
  useEffect(() => { load(); }, [load, production.updated_at]);
  if (error) return <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>;
  if (!orders) return <CircularProgress size={16} />;
  if (!orders.length) {
    return (
      <Typography sx={{ fontSize: 'var(--font-base)', color: 'text.secondary' }}>
        {production.state === 'draft'
          ? 'The work orders are created from the routing of the bill of materials when the order is confirmed.'
          : 'No work orders: the bill of materials has no routing.'}
      </Typography>
    );
  }
  const changed = (updated) => {
    setOrders((rows) => rows.map((r) => (r.id === updated.id ? updated : r)));
    load();
    onChanged();
  };
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {['Operation', 'Work Center', 'Planned', 'Expected', 'Real', 'Status', 'Timer'].map((h) => (
              <TableCell key={h} sx={headCellSx}>{h}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id}>
              <TableCell sx={cellSx}>{o.name}</TableCell>
              <TableCell sx={cellSx}>{o.workcenter_name}</TableCell>
              <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatDateTime(o.date_start, '—')}</TableCell>
              <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatMinutes(o.duration_expected)}</TableCell>
              <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatMinutes(o.duration)}</TableCell>
              <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}><Chip size="small" label={stateLabel(flow, o.state)} sx={{ height: 24, fontSize: 'var(--font-xs)' }} /></TableCell>
              <TableCell sx={cellSx}>
                <WorkorderControls order={o} productionState={production.state} losses={losses} onChanged={changed} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

function BomPreview({ production }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!production.bom_id) { setRows([]); return; }
    bomService.explode(production.bom_id, { quantity: production.product_qty, uom_id: production.product_uom_id, mode: 'phantom' })
      .then((result) => setRows(result.components))
      .catch((err) => setError(errorText(err, 'The components could not be computed.')));
  }, [production.bom_id, production.product_qty, production.product_uom_id]);
  if (error) return <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>;
  if (!rows) return <CircularProgress size={16} />;
  if (!rows.length) return <Typography sx={{ fontSize: 'var(--font-base)', color: 'text.secondary' }}>No bill of materials.</Typography>;
  return (
    <>
      <Table size="small">
        <TableHead>
          <TableRow>{['Component', 'To Consume', 'Unit', 'Operation'].map((h) => <TableCell key={h} sx={headCellSx}>{h}</TableCell>)}</TableRow>
        </TableHead>
        <TableBody>
          {rows.map((c, i) => (
            <TableRow key={i}>
              <TableCell sx={cellSx}>{c.product_name}</TableCell>
              <TableCell sx={cellSx}>{fmtQty(c.quantity)}</TableCell>
              <TableCell sx={cellSx}>{c.uom_name}</TableCell>
              <TableCell sx={cellSx}>{c.operation_name || ''}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary', mt: 0.5 }}>
        Quantities from the bill of materials for this order (kits replaced by their components, scrap allowance
        included). Confirming the order creates their stock moves and reserves what is in stock.
      </Typography>
    </>
  );
}

const MOVE_STATES = { draft: 'Draft', waiting: 'Waiting', confirmed: 'Waiting', partially_available: 'Partially Available',
  assigned: 'Available', done: 'Done', cancel: 'Cancelled' };
const lotsOf = (move) => move.lines.filter((l) => l.lot_name).map((l) => `${l.lot_name} (${fmtQty(l.quantity)})`).join(', ');

/** The stock moves of a confirmed order: what is reserved, consumed and made. */
function MovesTable({ title, rows, done, made = false }) {
  if (!rows.length) return null;
  return (
    <>
      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mt: 1 }}>{title}</Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            {['Product', 'Planned', done ? 'Done' : (made ? 'Produced' : 'Reserved'), 'Unit', 'Lots / Serial Numbers', 'Status'].map((h) => (
              <TableCell key={h} sx={headCellSx}>{h}</TableCell>))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((m) => (
            <TableRow key={m.id}>
              <TableCell sx={cellSx}>{m.product_name}{m.byproduct_id ? ' (by-product)' : ''}</TableCell>
              <TableCell sx={cellSx}>{fmtQty(m.product_uom_qty)}</TableCell>
              <TableCell sx={cellSx}>
                {m.state === 'done' ? fmtQty(m.quantity) : made ? '' : `${fmtQty(m.reserved_qty)}${m.product_uom_name && m.product_uom_name !== m.uom_name ? ` ${m.product_uom_name}` : ''}`}
              </TableCell>
              <TableCell sx={cellSx}>{m.uom_name}</TableCell>
              <TableCell sx={cellSx}>{lotsOf(m)}</TableCell>
              <TableCell sx={cellSx}>{made && !['done', 'cancel'].includes(m.state) ? 'To Produce' : (MOVE_STATES[m.state] || m.state)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

function ComponentsTab({ production }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const draft = production.state === 'draft';
  useEffect(() => {
    if (draft) return undefined;
    let alive = true;
    setError(null);
    productionService.moves(production.id)
      .then((result) => alive && setData(result))
      .catch((err) => alive && setError(errorText(err, 'The stock moves could not be loaded.')));
    return () => { alive = false; };
  }, [draft, production]);   // a new record object after every action (Check Availability changes moves only)
  if (draft) return <BomPreview production={production} />;
  if (error) return <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>;
  if (!data) return <CircularProgress size={16} />;
  const availability = AVAILABILITY[data.availability];
  const done = production.state === 'done';
  return (
    <>
      {!done && production.state !== 'cancel' && availability && (
        <Chip size="small" color={availability.color} label={availability.label} sx={{ fontSize: 'var(--font-sm)', mb: 0.5 }} />
      )}
      {!data.components.length && !data.products.length && (
        <Typography sx={{ fontSize: 'var(--font-base)', color: 'text.secondary' }}>No stock moves.</Typography>
      )}
      <MovesTable title="Components" rows={data.components} done={done} />
      <MovesTable title="Products" rows={data.products} done={done} made />
      {data.pickings.length > 0 && (
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary', mt: 1 }}>
          Transfers: {data.pickings.map((p) => `${p.name} (${MOVE_STATES[p.state] || p.state})`).join(', ')}
        </Typography>
      )}
    </>
  );
}

/** Produce: quantity made, lots / serial numbers, components really consumed, backorder for the rest. */
function ProduceDialog({ production, onClose, onDone }) {
  const [data, setData] = useState(null);
  const [values, setValues] = useState({ qty: String(Number(production.product_qty)), backorder: '', consumed: {} });
  const [error, setError] = useState(null);
  const [warning, setWarning] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    productionService.moves(production.id).then(setData)
      .catch((err) => setError(errorText(err, 'The components could not be loaded.')));
  }, [production.id]);
  const product = data?.products.find((m) => !m.byproduct_id);
  const ordered = Number(production.product_qty);
  const partial = Number(values.qty) > 0 && Number(values.qty) < ordered;
  const openComponents = (data?.components || []).filter((m) => !['done', 'cancel'].includes(m.state));
  // a change makes the last refusal (shortage, warning) out of date
  const set = (key, value) => { setValues((v) => ({ ...v, [key]: value })); setError(null); setWarning(null); };
  const submit = async (confirm = false) => {
    setBusy(true);
    setError(null);
    try {
      const body = producePayload({ ...values, confirm_consumption: confirm }, production, product);
      onDone(await productionService.produce(production.id, body));
    } catch (err) {
      if (err?.fieldErrors?.confirm_consumption) setWarning(err.fieldErrors.confirm_consumption);
      else setError(errorText(err, 'The order could not be produced.'));
    } finally {
      setBusy(false);
    }
  };
  const field = { size: 'small', InputLabelProps: { shrink: true } };
  return (
    <ActionDialog open title={`Produce ${production.name}`} submitLabel={warning ? 'Produce anyway' : 'Produce'}
      busy={busy} error={error} onClose={onClose} onSubmit={() => submit(Boolean(warning))}>
      {!data ? <CircularProgress size={16} /> : (
        <>
          <TextField {...field} type="number" label={`Quantity produced (of ${fmtQty(ordered)})`} value={values.qty}
            inputProps={{ min: 0, step: 'any' }} onChange={(e) => set('qty', e.target.value)} />
          {partial && (
            <TextField {...field} select label="The rest" value={values.backorder} onChange={(e) => set('backorder', e.target.value)}>
              <MenuItem value="yes" sx={{ fontSize: 'var(--font-base)' }}>Create a backorder for {fmtQty(ordered - Number(values.qty))}</MenuItem>
              <MenuItem value="no" sx={{ fontSize: 'var(--font-base)' }}>No backorder: the rest is not made</MenuItem>
            </TextField>
          )}
          {product?.tracking === 'lot' && (
            <TextField {...field} label="Lot number" value={values.lot_name || ''} onChange={(e) => set('lot_name', e.target.value)} />
          )}
          {product?.tracking === 'serial' && (
            <TextField {...field} label="Serial numbers (one per line)" multiline minRows={2} value={values.serials || ''}
              onChange={(e) => set('serials', e.target.value)}
              helperText={`${parseSerials(values.serials).length} of ${fmtQty(values.qty)}`} />
          )}
          {product && product.tracking !== 'none' && (
            <TextField {...field} type="date" label="Expiration date (optional)" value={values.expiration_date || ''}
              onChange={(e) => set('expiration_date', e.target.value)} />
          )}
          {openComponents.length > 0 && (
            <Table size="small">
              <TableHead>
                <TableRow>{['Component', 'Planned', 'Consumed', 'Unit'].map((h) => <TableCell key={h} sx={headCellSx}>{h}</TableCell>)}</TableRow>
              </TableHead>
              <TableBody>
                {openComponents.map((m) => {
                  const planned = plannedConsumption(m, values.qty, ordered);
                  return (
                    <TableRow key={m.id}>
                      <TableCell sx={cellSx}>{m.product_name}</TableCell>
                      <TableCell sx={cellSx}>{fmtQty(planned)}</TableCell>
                      <TableCell sx={cellSx}>
                        <TextField size="small" type="number" value={values.consumed[m.id] ?? ''} placeholder={String(planned)}
                          inputProps={{ min: 0, step: 'any', 'aria-label': `Consumed ${m.product_name}` }} sx={{ width: 110 }}
                          onChange={(e) => set('consumed', { ...values.consumed, [m.id]: e.target.value })} />
                      </TableCell>
                      <TableCell sx={cellSx}>{m.uom_name}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary' }}>
            Empty: the planned quantity. Reserved lots are consumed first. Open work orders are finished with the order.
          </Typography>
          {warning && <Alert severity="warning" sx={{ fontSize: 'var(--font-base)' }}>{warning}</Alert>}
        </>
      )}
    </ActionDialog>
  );
}

function ProductionPanel({ production, reload }) {
  const { can, isInstalled } = useAuth();
  const quality = can('quality_check', 'read') && isInstalled('quality');
  const [tab, setTab] = useState(production.state === 'draft' ? 1 : 0);
  return (
    <Box sx={{ mt: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 2 }}>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ minHeight: 44, mb: 1, '& .MuiTab-root': { minHeight: 44, fontSize: 'var(--font-base)', textTransform: 'none' } }}>
        <Tab label="Work Orders" />
        <Tab label="Components" />
        <Tab label="Cost Analysis" />
        <Tab label="Scrap" />
        {quality && <Tab label="Quality Checks" />}
      </Tabs>
      {tab === 0 && <WorkordersTab production={production} onChanged={reload} />}
      {tab === 1 && <ComponentsTab production={production} />}
      {tab === 2 && <CostAnalysis production={production} />}
      {tab === 3 && <ScrapTab production={production} onChanged={reload} />}
      {tab === 4 && quality && <QualityChecksPanel params={{ production_id: production.id }} onChanged={reload} />}
    </Box>
  );
}

// Subcontracting orders follow their purchase order: produced by its receipt, cancelled with it.
const SUBCONTRACT_HIDDEN = ['produce', 'cancel'];

/** The order's quality checks (smart button): how many, how many still to do or blocking. */
function useQualityChecks(production) {
  const { can, isInstalled } = useAuth();
  const [checks, setChecks] = useState([]);
  const id = production?.id && isInstalled('quality') && can('quality_check', 'read') ? production.id : null;
  useEffect(() => {
    setChecks([]);
    if (!id) return undefined;
    let alive = true;
    qualityCheckService.list({ production_id: id }).then((rows) => alive && setChecks(rows || [])).catch(() => {});
    return () => { alive = false; };
  }, [id, production?.state, production?.updated_at]);
  return checks;
}

function ProductionActions({ flow, record, setRecord, onAction }) {
  const [producing, setProducing] = useState(false);
  const [unbuilding, setUnbuilding] = useState(false);
  const notify = useNotify();
  const checks = useQualityChecks(record);
  const toDo = checks.filter((c) => c.blocking).length;
  const only = record.subcontractor_id ? flow.actions.map((a) => a.name).filter((n) => !SUBCONTRACT_HIDDEN.includes(n)) : null;
  return (
    <>
      <WorkflowBar flow={flow} state={record.state} only={only} onAction={onAction(record, setRecord, () => setProducing(true))}>
        {record.purchase_order_id && (
          <Button size="small" variant="outlined" sx={actionSx} onClick={() => openPurchaseOrder(record.purchase_order_id)}>
            Purchase Order
          </Button>
        )}
        {checks.length > 0 && (
          <Button size="small" variant="outlined" color={toDo ? 'warning' : 'primary'} sx={actionSx}
            onClick={() => openQualityChecks({ production_id: record.id, label: record.name })}>
            {toDo ? `Quality Checks (${toDo} to do)` : `Quality Checks (${checks.length})`}
          </Button>
        )}
        {record.state === 'done' && (
          <Button size="small" variant="outlined" sx={actionSx} onClick={() => setUnbuilding(true)}>Unbuild</Button>
        )}
      </WorkflowBar>
      {unbuilding && (
        <UnbuildDialog production={record} onClose={() => setUnbuilding(false)}
          onDone={(unbuild) => { setUnbuilding(false); notify.success(`${unbuild.name}: unbuilt.`); goToUnbuild(unbuild); }} />
      )}
      {producing && (
        <ProduceDialog production={record} onClose={() => setProducing(false)}
          onDone={(updated) => { setProducing(false); setRecord(updated); notify.success(`${updated.name}: produced.`); }} />
      )}
    </>
  );
}

/**
 * Manufacturing Orders, and with `subcontracted` Manufacturing > Subcontracting: the orders a purchase order of a
 * product with a subcontracting bill of materials created (backend services/mrp/subcontract.py). Those are not
 * created, produced or cancelled here: their purchase order and its receipt drive them.
 */
export function ManufacturingOrders({ subcontracted = false }) {
  const flow = useWorkflow('mrp_production');
  const companyDomain = useCompanyDomain();
  const notify = useNotify();
  if (!flow) return <Box sx={{ p: 3 }}><CircularProgress size={20} /></Box>;
  const title = subcontracted ? 'Subcontracting' : 'Manufacturing Orders';
  const server = { model: 'mrp_production', domain: [...companyDomain, ['subcontractor_id', subcontracted ? '!=' : '=', false]],
    sortFields: { product_name: 'product_id', state_label: 'state', date_label: 'date_start', subcontractor_name: 'subcontractor_id' } };
  const onAction = (record, setRecord, openProduce) => async (name) => {
    if (name === 'produce') { openProduce(); return; }
    try {
      setRecord(await productionService[name](record.id));
      notify.success(`${record.name}: ${flow.actions.find((a) => a.name === name)?.label || name} done.`);
    } catch (err) {
      notify.error(errorText(err, 'The action failed.'));
    }
  };
  return (
    <SimpleScreen
      title={title} breadcrumb={title} section={SECTION} afterChange={noop} server={server}
      listConfig={{
        title, registryModel: 'mrp_production', primaryKey: 'id', createButtonText: 'New',
        subtitle: subcontracted
          ? 'Made by subcontractors from components we send them; created by purchase orders'
          : 'Make products from their bill of materials and routing',
        columns: [
          { field: 'name', headerName: 'Reference', width: 150, sortable: true },
          { field: 'product_name', headerName: 'Product', flex: 1.4, sortable: true },
          ...(subcontracted ? [{ field: 'subcontractor_name', headerName: 'Subcontractor', flex: 1, sortable: true }] : []),
          { field: 'product_qty', headerName: 'Quantity', width: 100 },
          { field: 'date_label', headerName: 'Scheduled Start', width: 160, sortable: true },
          { field: 'origin', headerName: 'Source', width: 130 },
          { field: 'state_label', headerName: 'Status', width: 130, sortable: true },
        ],
      }}
      formConfig={(existing, record) => {
        const draft = (!record?.id || record.state === 'draft') && !record?.subcontractor_id;
        return {
          title, registryModel: 'mrp_production', primaryKey: 'id',
          formFields: [
            ...(existing ? [{ name: 'name', label: 'Reference', type: 'text', readOnly: true, cols: 1 }] : []),
            ...(record?.subcontractor_id ? [
              { name: 'subcontractor_id', label: 'Subcontractor', type: 'many2one', relation: { model: 'partner' }, readOnly: true, cols: 2 },
              { name: 'purchase_order_id', label: 'Purchase Order', type: 'many2one', relation: { model: 'purchase_order' }, readOnly: true, cols: 2 },
            ] : []),
            { name: 'product_id', label: 'Product', type: 'many2one', relation: { model: 'product', domain: PRODUCTS },
              required: true, readOnly: !draft, cols: 2 },
            { name: 'bom_id', label: 'Bill of Materials (empty: the product\'s default)', type: 'many2one', cols: 2, readOnly: !draft,
              relation: { model: 'mrp_bom', domain: [['type', '=', 'normal'], ...companyDomain] },
              depends_on: { field: 'product_id', filter_field: 'product_id' } },
            { name: 'product_qty', label: 'Quantity', type: 'number', cols: 4, readOnly: !draft },
            ...(record?.state === 'done' ? [
              { name: 'qty_produced', label: 'Produced', type: 'number', readOnly: true, cols: 4 },
              ...(record.lot_producing_id ? [{ name: 'lot_producing_id', label: 'Lot / Serial Number', type: 'many2one',
                relation: { model: 'stock_lot' }, readOnly: true, cols: 4 }] : []),
            ] : []),
            ...(record?.backorder_of_id ? [{ name: 'backorder_of_id', label: 'Backorder of', type: 'many2one',
              relation: { model: 'mrp_production' }, readOnly: true, cols: 4 }] : []),
            { name: 'product_uom_id', label: 'Unit (empty: the BOM\'s)', type: 'many2one', relation: { model: 'uom' },
              cols: 4, readOnly: !draft },
            { name: 'picking_type_id', label: 'Operation Type', type: 'many2one', cols: 2, readOnly: !draft,
              relation: { model: 'stock_picking_type', domain: [['code', '=', 'mrp_operation'], ...companyDomain] } },
            dateTimeField('date_start', 'Scheduled Start'),
            { name: 'date_finish', label: 'Scheduled End', type: 'datetime', readOnly: true, cols: 3 },
            { name: 'user_id', label: 'Responsible', type: 'many2one', relation: { model: 'users' }, cols: 3 },
            { name: 'origin', label: 'Source', type: 'text', cols: 3 },
            { name: 'priority', label: 'Priority', type: 'selection', options: PRIORITY, default: '0', cols: 3 },
            { name: 'note', label: 'Notes', type: 'textarea', rows: 2, cols: 1 },
          ],
        };
      }}
      decorate={(p) => ({
        ...trimFields(p, ['product_qty', 'qty_produced']),
        product_name: p.product_id__display || p.product_name || '',
        subcontractor_name: p.subcontractor_id__display || p.subcontractor_name || '',
        state_label: stateLabel(flow, p.state),
        date_label: formatDateTime(p.date_start, ''),
      })}
      fetchRecord={productionService.getById}
      toPayload={(form, existing) => productionPayload(form, existing, form.state || 'draft')}
      create={subcontracted ? undefined : productionService.create}
      update={productionService.update}
      remove={subcontracted ? undefined : productionService.delete}
      formExtras={({ record, reload, setRecord }) => ({
        actions: <ProductionActions flow={flow} record={record} setRecord={setRecord} onAction={onAction} />,
        panel: <ProductionPanel production={record} reload={reload} />,
      })}
    />
  );
}

// ---------------------------------------------------------------- work orders
function TimeLog({ order }) {
  const [rows, setRows] = useState([]);
  useEffect(() => { workorderService.time(order.id).then(setRows).catch(() => setRows([])); }, [order.id, order.updated_at]);
  if (!rows.length) return <Typography sx={{ fontSize: 'var(--font-base)', color: 'text.secondary' }}>No time tracked yet.</Typography>;
  return (
    <Table size="small">
      <TableHead>
        <TableRow>{['Start', 'End', 'Duration', 'Type', 'Note'].map((h) => <TableCell key={h} sx={headCellSx}>{h}</TableCell>)}</TableRow>
      </TableHead>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id}>
            <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatDateTime(r.date_start)}</TableCell>
            <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{r.date_end ? formatDateTime(r.date_end) : 'running'}</TableCell>
            <TableCell sx={cellSx}>{r.date_end ? formatMinutes(r.duration) : ''}</TableCell>
            <TableCell sx={cellSx}>{r.loss_name}</TableCell>
            <TableCell sx={cellSx}>{r.description || ''}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function WorkorderPanel({ order, setRecord, productionState }) {
  const losses = useLosses();
  return (
    <Box sx={{ mt: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 2 }}>
      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mb: 1 }}>Timer</Typography>
      <WorkorderControls order={order} productionState={productionState} losses={losses} onChanged={setRecord} />
      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mt: 2, mb: 0.5 }}>Time Log</Typography>
      <TimeLog order={order} />
    </Box>
  );
}

function useProductionStates(ids) {
  const [states, setStates] = useState({});
  const key = ids.join(',');
  useEffect(() => {
    if (!key) return;
    Promise.all(ids.map((id) => productionService.getById(id).then((p) => [id, p.state]).catch(() => [id, null])))
      .then((pairs) => setStates(Object.fromEntries(pairs)));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return states;
}

export function WorkOrders() {
  const flow = useWorkflow('mrp_workorder');
  const companyDomain = useCompanyDomain();
  const [current, setCurrent] = useState(null);
  const states = useProductionStates(current ? [current] : []);
  if (!flow) return <Box sx={{ p: 3 }}><CircularProgress size={20} /></Box>;
  const server = { model: 'mrp_workorder', domain: companyDomain,
    sortFields: { production_name: 'production_id', workcenter_name: 'workcenter_id', state_label: 'state', date_label: 'date_start' } };
  return (
    <SimpleScreen
      title="Work Orders" breadcrumb="Work Orders" section={SECTION} afterChange={noop} server={server}
      listConfig={{
        title: 'Work Orders', registryModel: 'mrp_workorder', primaryKey: 'id', readOnly: true, // created by the orders, never deleted
        subtitle: 'Operations of the manufacturing orders, by work center',
        columns: [
          { field: 'date_label', headerName: 'Scheduled', width: 150, sortable: true },
          { field: 'name', headerName: 'Operation', flex: 1, sortable: true },
          { field: 'production_name', headerName: 'Manufacturing Order', width: 160, sortable: true },
          { field: 'workcenter_name', headerName: 'Work Center', flex: 1, sortable: true },
          { field: 'expected_label', headerName: 'Expected', width: 100 },
          { field: 'duration_label', headerName: 'Real', width: 100 },
          { field: 'state_label', headerName: 'Status', width: 160, sortable: true },
        ],
      }}
      formConfig={(existing, record) => {
        const planning = ['pending', 'ready'].includes(record?.state) && !record?.date_started;
        return {
          title: 'Work Orders', registryModel: 'mrp_workorder', primaryKey: 'id',
          formFields: [
            { name: 'name', label: 'Operation', type: 'text', readOnly: true, cols: 3 },
            { name: 'production_name', label: 'Manufacturing Order', type: 'text', readOnly: true, cols: 3 },
            { name: 'product_name', label: 'Product', type: 'text', readOnly: true, cols: 3 },
            { name: 'state_label', label: 'Status', type: 'text', readOnly: true, cols: 3 },
            { name: 'workcenter_id', label: 'Work Center', type: 'many2one', relation: { model: 'mrp_workcenter', domain: companyDomain },
              readOnly: !planning, cols: 3 },
            { name: 'qty_production', label: 'Quantity', type: 'text', readOnly: true, cols: 3 },
            { name: 'expected_label', label: 'Expected Duration', type: 'text', readOnly: true, cols: 3 },
            { name: 'duration_label', label: 'Real Duration', type: 'text', readOnly: true, cols: 3 },
            planning ? dateTimeField('date_start', 'Scheduled Start') : { name: 'date_start', label: 'Scheduled Start', type: 'datetime', readOnly: true, cols: 3 },
            planning ? dateTimeField('date_finish', 'Scheduled End') : { name: 'date_finish', label: 'Scheduled End', type: 'datetime', readOnly: true, cols: 3 },
            { name: 'date_started', label: 'Started', type: 'datetime', readOnly: true, cols: 3 },
            { name: 'date_finished', label: 'Finished', type: 'datetime', readOnly: true, cols: 3 },
            { name: 'instructions', label: 'Instructions', type: 'textarea', rows: 3, cols: 1,
              readOnly: ['done', 'cancel'].includes(record?.state) },
          ],
        };
      }}
      decorate={(o) => ({
        ...trimFields(o, ['qty_production', 'qty_produced']),
        production_name: o.production_id__display || o.production_name || '',
        workcenter_name: o.workcenter_id__display || o.workcenter_name || '',
        state_label: stateLabel(flow, o.state),
        date_label: formatDateTime(o.date_start, ''),
        expected_label: formatMinutes(o.duration_expected),
        duration_label: formatMinutes(o.duration),
      })}
      fetchRecord={(id) => workorderService.getById(id).then((o) => { setCurrent(o.production_id); return o; })}
      toPayload={(form) => {
        const payload = { instructions: form.instructions?.trim() || null };
        if (form.date_start) payload.date_start = new Date(form.date_start).toISOString();
        if (form.date_finish) payload.date_finish = new Date(form.date_finish).toISOString();
        if (form.workcenter_id) payload.workcenter_id = Number(form.workcenter_id);
        return payload;
      }}
      update={workorderService.update}
      formExtras={({ record, setRecord }) => ({
        panel: <WorkorderPanel order={record} setRecord={setRecord} productionState={states[record.production_id]} />,
      })}
    />
  );
}

// ---------------------------------------------------------------- shop floor
export function ShopFloor() {
  const flow = useWorkflow('mrp_workorder');
  const losses = useLosses();
  const { activeCompanyId } = useCompany();
  const [centers, setCenters] = useState(null); // null while loading
  const [center, setCenter] = useState('');
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    workcenterService.getAll().then((rows) => {
      setCenters(rows);
      setCenter((c) => (rows.some((r) => r.id === c) ? c : rows[0]?.id || ''));
    }).catch((err) => setError(errorText(err, 'The work centers could not be loaded.')));
  }, [activeCompanyId]);
  const load = useCallback(() => {
    if (!center) { setOrders([]); return; }
    workorderService.list({ workcenter_id: center, state: 'ready,progress,pending' })
      .then((rows) => setOrders(rows.filter((r) => r.state !== 'pending' || r.is_running)))
      .catch((err) => setError(errorText(err, 'The work orders could not be loaded.')));
  }, [center]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000); // other tablets
    return () => clearInterval(timer);
  }, [load]);
  const waiting = useMemo(() => (orders || []).length, [orders]);
  return (
    <Box>
      <PageHeader
        title="Shop Floor"
        subtitle={orders ? `${waiting} work order${waiting === 1 ? '' : 's'} to do` : ''}
        actions={(
          <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1.5, flexWrap: 'wrap' }}>
            <TextField select size="small" label="Work Center" value={center} sx={{ minWidth: 240 }}
              onChange={(e) => { setOrders(null); setCenter(e.target.value); }}>
              {(centers || []).map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </TextField>
            <Button variant="outlined" sx={{ height: 40 }} onClick={load}>Refresh</Button>
          </Box>
        )}
      />
      {error && <Alert severity="error" sx={{ mb: 2, fontSize: 'var(--font-base)' }}>{error}</Alert>}
      {centers && !centers.length && !error && (
        <Card sx={{ gridColumn: '1 / -1' }}><EmptyState title="No work centers: create one in Manufacturing › Work Centers." /></Card>
      )}
      {orders === null ? <CircularProgress size={20} /> : (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))' }}>
          {orders.map((o) => (
            <Card key={o.id} variant="outlined" sx={{ borderColor: o.is_running ? 'success.main' : o.is_blocked ? 'error.main' : 'divider', borderWidth: 2, borderRadius: 'var(--radius-lg)' }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                  <Typography sx={{ fontSize: 'var(--font-lg)', fontWeight: 700 }}>{o.name}</Typography>
                  <Chip size="small" label={stateLabel(flow, o.state)} sx={{ fontSize: 'var(--font-sm)' }} />
                </Stack>
                <Typography sx={{ fontSize: 'var(--font-md)' }}>{o.production_name} · {o.product_name}</Typography>
                <Typography sx={{ fontSize: 'var(--font-base)', color: 'text.secondary', mb: 2 }}>
                  {fmtQty(o.qty_production)} to make · expected {formatMinutes(o.duration_expected)}
                  {o.date_start ? ` · planned ${formatDateTime(o.date_start)}` : ''}
                </Typography>
                {o.instructions && (
                  <Alert severity="info" icon={false} sx={{ fontSize: 'var(--font-base)', mb: 2, whiteSpace: 'pre-wrap' }}>{o.instructions}</Alert>
                )}
                <WorkorderControls large order={o} losses={losses}
                  onChanged={(updated) => { setOrders((rows) => rows.map((r) => (r.id === updated.id ? updated : r))); load(); }} />
              </CardContent>
            </Card>
          ))}
          {orders.length === 0 && center && (
            <Card sx={{ gridColumn: '1 / -1' }}><EmptyState title="Nothing to do on this work center." /></Card>
          )}
        </Box>
      )}
    </Box>
  );
}

// ---------------------------------------------------------------- downtime reasons
const LOSS_TYPES = [
  { value: 'availability', label: 'Availability (equipment, materials)' },
  { value: 'performance', label: 'Performance (setup, reduced speed)' },
  { value: 'quality', label: 'Quality' },
];

export function DowntimeReasons() {
  return (
    <SimpleScreen
      title="Downtime Reasons" breadcrumb="Downtime Reasons" section={SECTION} afterChange={noop}
      server={{ model: 'mrp_workcenter_productivity_loss', domain: [['active', '=', true], ['manual', '=', true]] }}
      listConfig={{
        title: 'Downtime Reasons', registryModel: 'mrp_workcenter_productivity_loss', primaryKey: 'id',
        createButtonText: 'New Reason', subtitle: 'Why a work order is blocked (the time log keeps the reason)',
        columns: [
          { field: 'name', headerName: 'Reason', flex: 1, sortable: true },
          { field: 'type_label', headerName: 'Category', flex: 1 },
          { field: 'sequence', headerName: 'Sequence', width: 100, sortable: true },
        ],
      }}
      formConfig={() => ({
        title: 'Downtime Reasons', registryModel: 'mrp_workcenter_productivity_loss', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Reason', type: 'text', required: true, cols: 2 },
          { name: 'loss_type', label: 'Category', type: 'selection', options: LOSS_TYPES, default: 'availability', cols: 4 },
          { name: 'sequence', label: 'Sequence', type: 'number', default: 10, cols: 4 },
        ],
      })}
      decorate={(l) => ({ ...l, type_label: LOSS_TYPES.find((t) => t.value === l.loss_type)?.label || l.loss_type })}
      toPayload={(form) => ({
        name: form.name?.trim(), loss_type: form.loss_type || 'availability',
        ...(form.sequence === '' || form.sequence == null ? {} : { sequence: Number(form.sequence) }),
      })}
      create={lossService.create}
      update={lossService.update}
      remove={lossService.delete}
    />
  );
}
