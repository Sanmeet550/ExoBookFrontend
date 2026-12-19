import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, IconButton, MenuItem, Stack, Table, TableBody, TableCell,
  TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import { ConfirmDialog } from '../common';
import Many2oneField from '../common/Many2oneField';
import { ActionDialog } from '../inventory/Valuation';
import { SettingsScreen } from '../inventory/InventorySettings';
import { cellSx, errorText, fmtQty, headCellSx } from '../inventory/stockShared';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { capacityService, planningService, scheduleService } from '../../services/resources/mrpService';
import { warehouseService } from '../../services/resources/warehouseService';
import { formatDateTime } from '../../utils/dateTime';
import { ROUTES, applyLines, loadLevel, missingVendors, num } from './mrpShared';

/**
 * Manufacturing > Planning: Replenishment Planning (MRP), Master Production Schedule, Capacity Planning; and
 * Manufacturing > Configuration > Settings. Backend services/mrp/planning.py, mps.py, capacity.py
 * (MANUFACTURING.md "Planning"). Planning only suggests: documents are created on request, as drafts.
 */
const pageSx = { p: 2 };
const titleSx = { fontSize: '1.125rem', fontWeight: 700 };
const introSx = { fontSize: '0.8125rem', color: 'text.secondary', mb: 1.5 };
const smallSx = { fontSize: '0.75rem' };
const STOCKABLE = [['product_type', '=', 'stockable']];

function useWarehouses() {
  const { activeCompanyId } = useCompany();
  const [warehouses, setWarehouses] = useState([]);
  useEffect(() => {
    let alive = true;
    warehouseService.getAll()
      .then((rows) => alive && setWarehouses((rows || []).filter((w) => !activeCompanyId || w.company_id === activeCompanyId)))
      .catch(() => alive && setWarehouses([]));
    return () => { alive = false; };
  }, [activeCompanyId]);
  return warehouses;
}

function WarehouseSelect({ warehouses, value, onChange, allLabel = 'All warehouses', sx }) {
  return (
    <TextField select size="small" label="Warehouse" value={value ?? ''} onChange={(e) => onChange(e.target.value)}
      sx={{ minWidth: 200, ...sx }} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
      {allLabel !== null && <MenuItem value="" sx={smallSx}>{allLabel}</MenuItem>}
      {warehouses.map((w) => <MenuItem key={w.id} value={w.id} sx={smallSx}>{w.name}</MenuItem>)}
    </TextField>
  );
}

// ---------------------------------------------------------------- Replenishment Planning (MRP)
export function ReplenishmentPlanning() {
  const notify = useNotify();
  const warehouses = useWarehouses();
  const [warehouseId, setWarehouseId] = useState('');
  const [run, setRun] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [edits, setEdits] = useState({});
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    planningService.latest().then((r) => setRun(r || null))
      .catch((err) => setError(errorText(err, 'The last planning could not be loaded.')))
      .finally(() => setLoading(false));
  }, []);

  const suggestions = run?.result?.suggestions || [];
  const shown = warehouseId ? suggestions.filter((s) => s.warehouse_id === Number(warehouseId)) : suggestions;
  const open = shown.filter((s) => !s.created && s.action !== 'none');
  const lines = applyLines(shown, selected, edits);
  const noVendor = missingVendors(shown, selected, edits);

  const compute = async () => {
    setBusy(true);
    setError(null);
    try {
      setRun(await planningService.run(warehouseId || null));
      setSelected(new Set());
      setEdits({});
    } catch (err) {
      setError(errorText(err, 'The planning could not be computed.'));
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    setBusy(true);
    try {
      const created = await planningService.apply(run.id, lines);
      const names = [...created.productions, ...created.purchases].map((d) => d.name).join(', ');
      notify.success(`Created as drafts: ${names}. Confirm them in Manufacturing Orders and Purchase.`);
      setRun(await planningService.latest());
      setSelected(new Set());
      setEdits({});
    } catch (err) {
      notify.error(errorText(err, 'The documents could not be created.'));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  const toggle = (key) => setSelected((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const edit = (key, field, value) => setEdits((e) => ({ ...e, [key]: { ...e[key], [field]: value } }));

  return (
    <Box sx={pageSx}>
      <Typography sx={titleSx}>Replenishment Planning</Typography>
      <Typography sx={introSx}>
        What to make or buy, and when, so that stock covers the demand (confirmed sales, components of orders, the
        forecast) and stays above the reordering rules. Nothing is ordered until you create the documents, and they
        are created as drafts: manufacturing orders to confirm, requests for quotation.
      </Typography>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5, flexWrap: 'wrap' }}>
        <WarehouseSelect warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} />
        <Button size="small" variant="contained" onClick={compute} disabled={busy}
          startIcon={busy ? <CircularProgress size={12} /> : null}>Run Planning</Button>
        <Button size="small" variant="outlined" disabled={busy || !lines.length || noVendor.length > 0}
          onClick={() => setAsking(true)}>Create Drafts ({lines.length})</Button>
        {run && (
          <Typography sx={{ ...smallSx, color: 'text.secondary' }}>
            Computed {formatDateTime(run.finished_at || run.started_at, '')} up to {run.result?.horizon_end}
          </Typography>
        )}
      </Stack>
      {noVendor.length > 0 && (
        <Alert severity="warning" sx={{ ...smallSx, mb: 1 }}>Choose the vendor of: {noVendor.join(', ')}.</Alert>
      )}
      {error && <Alert severity="error" sx={{ ...smallSx, mb: 1 }}>{error}</Alert>}
      {loading ? <CircularProgress size={18} /> : !run ? (
        <Typography sx={{ ...smallSx, color: 'text.secondary' }}>No planning yet: Run Planning.</Typography>
      ) : !shown.length ? (
        <Typography sx={{ ...smallSx, color: 'text.secondary' }}>Nothing to replenish: stock covers the demand.</Typography>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ '& td, & th': { whiteSpace: 'nowrap' } }}>
          <TableHead>
            <TableRow>
              <TableCell sx={headCellSx} padding="checkbox">
                <Checkbox size="small" checked={open.length > 0 && open.every((s) => selected.has(s.key))}
                  onChange={(e) => setSelected(e.target.checked ? new Set(open.map((s) => s.key)) : new Set())}
                  inputProps={{ 'aria-label': 'Select all suggestions' }} />
              </TableCell>
              {['Product', 'Warehouse', 'Action', 'Quantity', 'Order By', 'Needed', 'Vendor', 'Document', 'Why'].map((h) => (
                <TableCell key={h} sx={headCellSx}>{h}</TableCell>))}
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((s) => {
              const done = Boolean(s.created);
              const selectable = !done && s.action !== 'none';
              return (
                <TableRow key={s.key} hover>
                  <TableCell padding="checkbox">
                    <Checkbox size="small" disabled={!selectable} checked={selected.has(s.key)} onChange={() => toggle(s.key)}
                      inputProps={{ 'aria-label': `Select ${s.product_name}` }} />
                  </TableCell>
                  <TableCell sx={cellSx}>{s.product_name}</TableCell>
                  <TableCell sx={cellSx}>{s.warehouse_name}</TableCell>
                  <TableCell sx={cellSx}>
                    <Chip size="small" label={ROUTES[s.action] || s.action} sx={{ fontSize: '0.6875rem' }}
                      color={s.action === 'none' ? 'default' : s.action === 'buy' ? 'info' : 'primary'} variant="outlined" />
                  </TableCell>
                  <TableCell sx={cellSx}>
                    {selectable ? (
                      <TextField size="small" type="number" value={edits[s.key]?.quantity ?? fmtQty(s.quantity)} sx={{ width: 90, mr: 0.5 }}
                        inputProps={{ min: 0, step: 'any', 'aria-label': `Quantity of ${s.product_name}`, style: { padding: '4px 8px' } }}
                        onChange={(e) => edit(s.key, 'quantity', e.target.value)} />
                    ) : `${fmtQty(s.quantity)} `}{s.uom_name}
                  </TableCell>
                  <TableCell sx={cellSx}>
                    {s.date_release}{s.late && <Chip size="small" color="error" label="Late" sx={{ ml: 0.5, fontSize: '0.625rem', height: 18 }} />}
                  </TableCell>
                  <TableCell sx={cellSx}>{s.date_needed}</TableCell>
                  <TableCell sx={{ ...cellSx, minWidth: 180 }}>
                    {s.action === 'buy' && selectable ? (
                      <Many2oneField model="partner" label="" value={edits[s.key]?.vendor_id ?? s.vendor_id ?? ''}
                        selectedLabel={edits[s.key]?.vendor_id ? undefined : s.vendor_name}
                        onChange={(id) => edit(s.key, 'vendor_id', id)} inline />
                    ) : (s.vendor_name || '')}
                  </TableCell>
                  <TableCell sx={{ ...cellSx, fontWeight: 600 }}>{s.created?.name || ''}</TableCell>
                  <TableCell sx={{ ...cellSx, whiteSpace: 'normal !important', minWidth: 220 }}>{s.reason}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </Box>
      )}
      <ConfirmDialog open={asking} title="Create draft documents?" confirmLabel="Create Drafts" busy={busy}
        message={`${lines.length} suggestion(s) become draft manufacturing orders and requests for quotation (one per vendor). Nothing is confirmed: review and confirm them afterwards.`}
        onConfirm={apply} onClose={() => setAsking(false)} />
    </Box>
  );
}

// ---------------------------------------------------------------- Master Production Schedule
const GRID_ROWS = [
  ['starting', 'Starting Stock'], ['forecast', 'Forecast'], ['actual_demand', 'Actual Demand'], ['incoming', 'Incoming'],
  ['suggested', 'Suggested'], ['replenish', 'To Replenish'], ['projected', 'Projected Stock'],
];
const periodLabel = (start, period) => {
  const d = new Date(`${start}T00:00:00`);
  return period === 'week'
    ? `Week of ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
};

function ScheduleCellInput({ value, label, onSave, highlight }) {
  const [text, setText] = useState(fmtQty(value));
  useEffect(() => { setText(fmtQty(value)); }, [value]);
  const commit = () => { if (num(text) !== null && Number(text) !== Number(value)) onSave(num(text)); else setText(fmtQty(value)); };
  return (
    <TextField size="small" type="number" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
      inputProps={{ min: 0, step: 'any', 'aria-label': label, style: { textAlign: 'right', padding: '3px 6px' } }}
      sx={{ width: 90, '& input': { fontSize: '0.75rem', fontWeight: highlight ? 700 : 400 } }} />
  );
}

export function MasterProductionSchedule() {
  const notify = useNotify();
  const warehouses = useWarehouses();
  const [warehouseId, setWarehouseId] = useState('');
  const [grid, setGrid] = useState(null);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(null);
  const [ordering, setOrdering] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    scheduleService.grid(warehouseId || null).then(setGrid)
      .catch((err) => setError(errorText(err, 'The schedule could not be loaded.')));
  }, [warehouseId]);
  useEffect(() => { load(); }, [load]);

  const save = async (row, date, data) => {
    try {
      await scheduleService.setForecast(row.id, { date, ...data });
      load();
    } catch (err) {
      notify.error(errorText(err, 'The quantity could not be saved.'));
    }
  };
  const add = async () => {
    setBusy(true);
    try {
      await scheduleService.create({
        product_id: Number(adding.product_id), warehouse_id: adding.warehouse_id ? Number(adding.warehouse_id) : null,
        forecast_target_qty: num(adding.forecast_target_qty) ?? 0, min_to_replenish: num(adding.min_to_replenish) ?? 0,
        max_to_replenish: num(adding.max_to_replenish) ?? 0,
      });
      setAdding(null);
      load();
    } catch (err) {
      setAdding((a) => ({ ...a, error: errorText(err, 'The product could not be added.') }));
    } finally {
      setBusy(false);
    }
  };
  const order = async () => {
    setBusy(true);
    try {
      const created = await scheduleService.order(ordering.row.id, ordering.cell.date, ordering.vendor_id);
      notify.success(`${created.name} created as a draft.`);
      setOrdering(null);
      load();
    } catch (err) {
      setOrdering((o) => ({ ...o, error: errorText(err, 'The document could not be created.') }));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await scheduleService.delete(removing.id);
      setRemoving(null);
      load();
    } catch (err) {
      notify.error(errorText(err, 'The product could not be removed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={pageSx}>
      <Typography sx={titleSx}>Master Production Schedule</Typography>
      <Typography sx={introSx}>
        Forecast the demand of your key products per period. Actual demand uses up the forecast; the suggestion keeps
        the projected stock at the safety stock. Change To Replenish to plan your own quantity, then Order: a draft
        manufacturing order or request for quotation is created.
      </Typography>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        <WarehouseSelect warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} />
        <Button size="small" variant="contained" onClick={() => setAdding({ warehouse_id: warehouseId || '' })}>Add Product</Button>
      </Stack>
      {error && <Alert severity="error" sx={{ ...smallSx, mb: 1 }}>{error}</Alert>}
      {!grid ? <CircularProgress size={18} /> : !grid.rows.length ? (
        <Typography sx={{ ...smallSx, color: 'text.secondary' }}>No product in the schedule: Add Product.</Typography>
      ) : grid.rows.map((row) => (
        <Box key={row.id} sx={{ mb: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1, overflowX: 'auto' }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.5, py: 0.75, bgcolor: 'action.hover' }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>{row.product_name}</Typography>
            <Typography sx={{ ...smallSx, color: 'text.secondary' }}>
              {row.warehouse_name} · {ROUTES[row.route]} · safety stock {fmtQty(row.forecast_target_qty)}
              {Number(row.min_to_replenish) > 0 && ` · min ${fmtQty(row.min_to_replenish)}`}
              {Number(row.max_to_replenish) > 0 && ` · max ${fmtQty(row.max_to_replenish)}`}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Tooltip title="Remove from the schedule">
              <IconButton size="small" onClick={() => setRemoving(row)} aria-label={`Remove ${row.product_name}`}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={headCellSx} />
                {grid.periods.map((p) => <TableCell key={p.start} align="right" sx={headCellSx}>{periodLabel(p.start, grid.period)}</TableCell>)}
              </TableRow>
            </TableHead>
            <TableBody>
              {GRID_ROWS.map(([field, label]) => (
                <TableRow key={field}>
                  <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap', fontWeight: field === 'replenish' || field === 'projected' ? 600 : 400 }}>{label}</TableCell>
                  {row.cells.map((cell) => (
                    <TableCell key={cell.date} align="right" sx={{
                      ...cellSx, color: field === 'projected' && cell.below_safety ? 'error.main' : undefined,
                    }}>
                      {field === 'forecast' ? (
                        <ScheduleCellInput value={cell.forecast} label={`Forecast ${row.product_name} ${cell.date}`}
                          onSave={(v) => save(row, cell.date, { forecast_qty: v })} />
                      ) : field === 'replenish' ? (
                        <Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={0.25}>
                          {cell.replenish_updated && (
                            <Tooltip title="Back to the suggestion">
                              <IconButton size="small" onClick={() => save(row, cell.date, { reset_replenish: true })}
                                aria-label={`Use the suggestion for ${cell.date}`}><RestartAltIcon sx={{ fontSize: 16 }} /></IconButton>
                            </Tooltip>
                          )}
                          <ScheduleCellInput value={cell.replenish} highlight={cell.replenish_updated}
                            label={`To replenish ${row.product_name} ${cell.date}`}
                            onSave={(v) => save(row, cell.date, { replenish_qty: v })} />
                        </Stack>
                      ) : fmtQty(cell[field])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              <TableRow>
                <TableCell sx={cellSx} />
                {row.cells.map((cell) => (
                  <TableCell key={cell.date} align="right" sx={cellSx}>
                    {Number(cell.replenish) > 0 && row.route !== 'none' && (
                      <Button size="small" variant="outlined" sx={{ fontSize: '0.6875rem', py: 0, minWidth: 0 }}
                        onClick={() => setOrdering({ row, cell, vendor_id: '' })}>Order</Button>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </Box>
      ))}
      {adding && (
        <ActionDialog open title="Add a product to the schedule" submitLabel="Add" busy={busy} error={adding.error}
          onClose={() => setAdding(null)} onSubmit={add}>
          <Many2oneField model="product" label="Product" required domain={STOCKABLE} value={adding.product_id ?? ''}
            onChange={(id) => setAdding((a) => ({ ...a, product_id: id }))} />
          <WarehouseSelect warehouses={warehouses} value={adding.warehouse_id} allLabel="Default warehouse"
            onChange={(v) => setAdding((a) => ({ ...a, warehouse_id: v }))} />
          {[['forecast_target_qty', 'Safety stock'], ['min_to_replenish', 'Minimum to replenish'], ['max_to_replenish', 'Maximum to replenish (0: none)']].map(([field, label]) => (
            <TextField key={field} size="small" type="number" label={label} value={adding[field] ?? ''} InputLabelProps={{ shrink: true }}
              inputProps={{ min: 0, step: 'any' }} onChange={(e) => setAdding((a) => ({ ...a, [field]: e.target.value }))} />
          ))}
        </ActionDialog>
      )}
      {ordering && (
        <ActionDialog open title={`Order ${ordering.row.product_name}`} submitLabel="Create Draft" busy={busy}
          error={ordering.error} onClose={() => setOrdering(null)} onSubmit={order}>
          <Typography sx={smallSx}>
            {ordering.row.route === 'manufacture'
              ? `A draft manufacturing order for ${fmtQty(ordering.cell.replenish)} (${periodLabel(ordering.cell.date, grid.period)}). Confirm it in Manufacturing Orders.`
              : `A request for quotation for ${fmtQty(ordering.cell.replenish)} (${periodLabel(ordering.cell.date, grid.period)}). Confirm it in Purchase.`}
          </Typography>
          {ordering.row.route === 'buy' && (
            <Many2oneField model="partner" label="Vendor (empty: the last vendor of the product)" value={ordering.vendor_id}
              onChange={(id) => setOrdering((o) => ({ ...o, vendor_id: id }))} />
          )}
        </ActionDialog>
      )}
      <ConfirmDialog open={Boolean(removing)} title="Remove from the schedule?" confirmLabel="Remove" busy={busy}
        message={removing ? `${removing.product_name} and its forecasts leave the schedule. Documents already created stay.` : ''}
        onConfirm={remove} onClose={() => setRemoving(null)} />
    </Box>
  );
}

// ---------------------------------------------------------------- Capacity Planning
const LOAD_COLORS = { none: 'text.disabled', ok: 'success.main', high: 'warning.main', over: 'error.main' };
const isoDay = (d) => d.toISOString().slice(0, 10);

export function CapacityPlanning() {
  const today = useMemo(() => new Date(), []);
  const [range, setRange] = useState({ date_from: isoDay(today), date_to: isoDay(new Date(today.getTime() + 13 * 86400000)) });
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    setError(null);
    capacityService.load(range).then((r) => alive && setRows(r))
      .catch((err) => alive && setError(errorText(err, 'The capacity could not be computed.')));
    return () => { alive = false; };
  }, [range]);
  const days = rows?.[0]?.days.map((d) => d.date) || [];
  return (
    <Box sx={pageSx}>
      <Typography sx={titleSx}>Capacity Planning</Typography>
      <Typography sx={introSx}>
        Load of each work center per day: planned minutes of its open work orders against the working time of its
        calendar. Over 100 % the work center is overloaded: replan orders or move operations to an alternative.
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
        {[['date_from', 'From'], ['date_to', 'To']].map(([field, label]) => (
          <TextField key={field} size="small" type="date" label={label} value={range[field]} InputLabelProps={{ shrink: true }}
            onChange={(e) => e.target.value && setRange((r) => ({ ...r, [field]: e.target.value }))} />
        ))}
      </Stack>
      {error && <Alert severity="error" sx={{ ...smallSx, mb: 1 }}>{error}</Alert>}
      {!rows ? <CircularProgress size={18} /> : !rows.length ? (
        <Typography sx={{ ...smallSx, color: 'text.secondary' }}>No work centers.</Typography>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={headCellSx}>Work Center</TableCell>
                {days.map((d) => (
                  <TableCell key={d} align="center" sx={headCellSx}>
                    {new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.workcenter_id}>
                  <TableCell sx={{ ...cellSx, fontWeight: 600 }}>{row.name}</TableCell>
                  {row.days.map((d) => {
                    const level = loadLevel(d.load);
                    return (
                      <TableCell key={d.date} align="center" sx={cellSx}>
                        <Tooltip title={`${Math.round(Number(d.planned))} of ${Math.round(Number(d.available))} working minutes`}>
                          <Typography sx={{ ...smallSx, fontWeight: 600, whiteSpace: 'nowrap', color: LOAD_COLORS[level] }}>
                            {level === 'none' ? (Number(d.planned) > 0 ? `${Math.round(Number(d.planned))} min` : '—') : `${Number(d.load)} %`}
                          </Typography>
                        </Tooltip>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </Box>
  );
}

// ---------------------------------------------------------------- Settings
export function ManufacturingSettings() {
  return (
    <SettingsScreen
      title="Manufacturing Settings"
      intro="Planning and costing rules of the active company; a warehouse can set its own purchase lead time."
      sections={[{ category: 'Manufacturing', title: 'Planning and costing', subtitle: 'Replenishment planning, the Master Production Schedule and the overhead absorbed by manufacturing orders.' }]}
    />
  );
}
