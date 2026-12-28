import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField,
  Typography,
} from '@mui/material';
import {
  FactCheckOutlined, Inventory2Outlined, LockOpenOutlined, LockOutlined,
} from '@mui/icons-material';
import { DynamicListView, FilterBar } from '../common';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { periodService, valuationService } from '../../services/resources/valuationService';
import { formatDateTime } from '../../utils/dateTime';
import { actionSx, errorText, fmtQty, useStockLookups } from './stockShared';

/**
 * Inventory > Valuation screens (backend: api/valuation.py). INVENTORY_VALUATION_LOGIC.md.
 *
 *   Stock Valuation     quantity, value and unit cost per product (at a date); standard price / revaluation
 *   Valuation Layers    every valuation entry (read-only: corrections are new layers), one page at a time
 *   Inventory Periods   close a month (snapshots), reopen with a reason, one page at a time
 * (Layers and Periods load from the generic search, POST /records/{model}/search; Stock Valuation is a report.)
 */
export const COSTING_LABELS = { average: 'Average (AVCO)', fifo: 'FIFO', standard: 'Standard' };
export const LAYER_KINDS = {
  in: 'Receipt', out: 'Delivery', return_in: 'Customer Return', return_out: 'Vendor Return', adjustment: 'Adjustment',
  revaluation: 'Revaluation', landed_cost: 'Landed Cost', price_diff: 'Price Difference',
  negative_correction: 'Negative Stock Correction', rounding: 'Rounding',
};
const PERIOD_STATES = { open: 'Open', closing: 'Closing', closed: 'Closed' };
const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
const isNegative = (value) => String(value ?? '').startsWith('-') && /[1-9]/.test(String(value));

function ActionDialog({ title, open, onClose, onSubmit, children, submitLabel = 'Confirm', busy, error }) {
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>{title}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>}
        {children}
      </DialogContent>
      <DialogActions>
        <Button size="small" sx={actionSx} onClick={onClose} disabled={busy}>Cancel</Button>
        <Button size="small" variant="contained" sx={actionSx} onClick={onSubmit} disabled={busy}
          startIcon={busy ? <CircularProgress size={12} /> : null}>
          {submitLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Stock Valuation
const summaryConfig = {
  title: 'Stock Valuation',
  registryModel: 'stock_valuation_layer',
  subtitle: 'Quantity and value of the stock, from the valuation layers',
  primaryKey: 'product_id',
  readOnly: true,
  searchFilters: [
    { key: 'average', label: 'Average', group: 'method', domain: { match: 'all', conditions: [{ field: 'costing_method', operator: '=', value: 'average' }] } },
    { key: 'fifo', label: 'FIFO', group: 'method', domain: { match: 'all', conditions: [{ field: 'costing_method', operator: '=', value: 'fifo' }] } },
    { key: 'standard', label: 'Standard', group: 'method', domain: { match: 'all', conditions: [{ field: 'costing_method', operator: '=', value: 'standard' }] } },
    { key: 'negative', label: 'Negative Stock', group: 'qty', domain: { match: 'all', conditions: [{ field: 'is_negative', operator: '=', value: true }] } },
  ],
  columns: [
    { field: 'product_label', headerName: 'Product', flex: 1.6, sortable: true },
    { field: 'method_label', headerName: 'Costing', width: 130, sortable: true },
    { field: 'quantity_label', headerName: 'Quantity', width: 110, align: 'right' },
    { field: 'unit_cost_label', headerName: 'Unit Cost', width: 120, align: 'right' },
    { field: 'value_label', headerName: 'Value', width: 140, align: 'right' },
    { field: 'standard_label', headerName: 'Standard Price', width: 130, align: 'right' },
  ],
};

export function StockValuation() {
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const { can, isAdmin } = useAuth();
  const lookups = useStockLookups();
  const [rows, setRows] = useState([]);
  const [at, setAt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [dialog, setDialog] = useState(null);   // {row, mode: 'standard' | 'revalue', value, amountMode, reason}
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await valuationService.summary({ at }));
    } catch (err) {
      setError(errorText(err, 'Failed to load the stock valuation.'));
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, at]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canApprove = can('product_cost', 'approve');
  const data = rows.map((r) => ({
    ...r,
    product_label: r.default_code ? `[${r.default_code}] ${r.product_name}` : (r.product_name || lookups.name.product(r.product_id)),
    method_label: COSTING_LABELS[r.costing_method] || r.costing_method,
    quantity_label: fmtQty(r.quantity),
    unit_cost_label: fmtQty(r.unit_cost),
    value_label: fmtQty(r.value),
    standard_label: r.costing_method === 'standard' ? fmtQty(r.standard_price) : '',
    is_negative: isNegative(r.quantity),
  }));
  const total = rows.reduce((sum, r) => sum + Number(r.value || 0), 0);

  const openDialog = (row) => {
    if (!canApprove || at) return;
    setDialogError(null);
    setDialog({ row, mode: row.costing_method === 'standard' ? 'standard' : 'revalue', value: '', amountMode: 'unit', reason: '' });
  };

  const submit = async () => {
    setBusy(true);
    setDialogError(null);
    try {
      const { row, mode, value, amountMode, reason } = dialog;
      if (mode === 'standard') {
        await valuationService.setStandardPrice(row.product_id, { standard_price: value, reason });
      } else {
        await valuationService.revalue(row.product_id, amountMode === 'unit'
          ? { new_unit_cost: value, reason } : { amount: value, reason });
      }
      notify.success(mode === 'standard' ? 'Standard price changed.' : 'Stock revalued.');
      setDialog(null);
      loadData();
    } catch (err) {
      setDialogError(errorText(err, 'The change was refused.'));
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    try {
      const found = await valuationService.integrity();
      setNotice(found.length === 0
        ? { severity: 'success', text: 'Valuation is consistent: the layers, the cost cache and the stock levels agree.' }
        : { severity: 'warning', text: `${found.length} difference(s): ${found.slice(0, 3).map((p) => `${p.product_name}: ${p.message}`).join(' · ')}${found.length > 3 ? ' …' : ''}` });
    } catch (err) {
      setNotice({ severity: 'error', text: errorText(err, 'The check failed.') });
    }
  };

  const opening = async () => {
    if (!window.confirm('Value the stock that has no valuation yet (received before valuation existed) at the current cost of each product?')) return;
    try {
      const created = await valuationService.opening({ reason: 'Opening valuation' });
      notify.success(created.length ? `${created.length} product(s) valued.` : 'Nothing to value: every quantity already has its layers.');
      loadData();
    } catch (err) {
      setNotice({ severity: 'error', text: errorText(err, 'The opening valuation failed.') });
    }
  };

  return (
    <Box>
      <DynamicListView
        config={summaryConfig}
        headerActions={(
          <>
            {canApprove && (
              <Button size="small" variant="outlined" sx={actionSx} onClick={opening}
                startIcon={<Inventory2Outlined sx={{ fontSize: 18 }} />}>
                Opening Valuation
              </Button>
            )}
            {isAdmin && (
              <Button size="small" variant="outlined" sx={actionSx} onClick={check}
                startIcon={<FactCheckOutlined sx={{ fontSize: 18 }} />}>
                Check Integrity
              </Button>
            )}
          </>
        )}
        filterBar={(
          <>
            <FilterBar>
              <TextField label="Valuation at" type="date" size="small" value={at} onChange={(e) => setAt(e.target.value)}
                sx={{ width: 170 }} {...fieldSx} />
              <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
                Total value: <strong>{fmtQty(total.toFixed(2))}</strong>
              </Typography>
              {canApprove && !at && (
                <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', ml: { md: 'auto' } }}>
                  Click a product to change its standard price or revalue its stock.
                </Typography>
              )}
            </FilterBar>
            {notice && (
              <Alert severity={notice.severity} sx={{ mb: 2, fontSize: 'var(--font-base)' }} onClose={() => setNotice(null)}>{notice.text}</Alert>
            )}
          </>
        )}
        data={data}
        loading={loading || !lookups.ready}
        error={error}
        onRowClick={openDialog}
        onRefresh={loadData}
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Stock Valuation' }]}
      />
      {dialog && (
        <ActionDialog
          open
          title={`${dialog.mode === 'standard' ? 'Standard Price' : 'Revalue'}: ${dialog.row.product_name}`}
          onClose={() => setDialog(null)}
          onSubmit={submit}
          busy={busy}
          error={dialogError}
          submitLabel={dialog.mode === 'standard' ? 'Change Price' : 'Revalue'}
        >
          <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
            On hand {fmtQty(dialog.row.quantity)} · value {fmtQty(dialog.row.value)} · unit cost {fmtQty(dialog.row.unit_cost)}
          </Typography>
          {dialog.mode === 'revalue' && (
            <TextField select size="small" label="Revalue by" value={dialog.amountMode}
              onChange={(e) => setDialog((d) => ({ ...d, amountMode: e.target.value }))} {...fieldSx}>
              <MenuItem value="unit" sx={{ fontSize: 'var(--font-base)' }}>New unit cost</MenuItem>
              <MenuItem value="amount" sx={{ fontSize: 'var(--font-base)' }}>Amount added to the value (negative: removed)</MenuItem>
            </TextField>
          )}
          <TextField size="small" autoFocus
            label={dialog.mode === 'standard' ? 'New standard price' : (dialog.amountMode === 'unit' ? 'New unit cost' : 'Amount')}
            value={dialog.value} onChange={(e) => setDialog((d) => ({ ...d, value: e.target.value }))}
            inputProps={{ inputMode: 'decimal' }} {...fieldSx} />
          <TextField size="small" label="Reason" required multiline minRows={2} value={dialog.reason}
            onChange={(e) => setDialog((d) => ({ ...d, reason: e.target.value }))} {...fieldSx} />
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>
            The difference is recorded as a revaluation layer for the stock on hand; past entries are not changed.
          </Typography>
        </ActionDialog>
      )}
    </Box>
  );
}

// ---------------------------------------------------------------- Valuation Layers
const CORRECTIONS = ['revaluation', 'landed_cost', 'price_diff', 'negative_correction', 'rounding'];

const layersConfig = {
  title: 'Valuation Layers',
  registryModel: 'stock_valuation_layer',
  subtitle: 'Every valuation entry: corrections are new entries, never edits',
  primaryKey: 'id',
  readOnly: true,
  defaultOrderBy: 'date_label',
  defaultOrder: 'desc',
  searchFilters: [
    { key: 'in', label: 'Incoming', group: 'dir', domain: { match: 'all', conditions: [{ field: 'quantity', operator: '>', value: 0 }] } },
    { key: 'out', label: 'Outgoing', group: 'dir', domain: { match: 'all', conditions: [{ field: 'quantity', operator: '<', value: 0 }] } },
    { key: 'corrections', label: 'Corrections', group: 'kind', domain: { match: 'all', conditions: [{ field: 'layer_kind', operator: 'in', value: CORRECTIONS }] } },
    { key: 'provisional', label: 'Provisional', group: 'kind', domain: { match: 'all', conditions: [{ field: 'is_provisional', operator: 'true' }] } },
  ],
  columns: [
    { field: 'date_label', headerName: 'Date', width: 140, sortable: true },
    { field: 'product_name', headerName: 'Product', flex: 1.4 },
    { field: 'kind_label', headerName: 'Type', width: 150, sortable: true },
    { field: 'description', headerName: 'Reference', flex: 1.2 },
    { field: 'quantity_label', headerName: 'Quantity', width: 100, align: 'right', sortable: true },
    { field: 'unit_cost_label', headerName: 'Unit Cost', width: 110, align: 'right', sortable: true },
    { field: 'value_label', headerName: 'Value', width: 120, align: 'right', sortable: true },
    { field: 'remaining_label', headerName: 'Remaining', width: 100, align: 'right' },
    { field: 'method_label', headerName: 'Costing', width: 110 },
  ],
};
const LAYER_SORT_FIELDS = {
  date_label: 'valuation_date', kind_label: 'layer_kind', quantity_label: 'quantity', unit_cost_label: 'unit_cost',
  value_label: 'value',
};
const layerRow = (l) => ({
  ...l,
  date_label: formatDateTime(l.valuation_date),
  product_name: l.product_id__display || '',
  kind_label: `${LAYER_KINDS[l.layer_kind] || l.layer_kind}${l.is_provisional ? ' (provisional)' : ''}`,
  quantity_label: fmtQty(l.quantity),
  unit_cost_label: fmtQty(l.unit_cost),
  value_label: fmtQty(l.value),
  remaining_label: /[1-9]/.test(String(l.remaining_qty)) ? fmtQty(l.remaining_qty) : '',
  method_label: COSTING_LABELS[l.costing_method] || l.costing_method,
});
const NO_ROWS = [];

export function ValuationLayers() {
  const { activeCompanyId } = useCompany();
  const [reloadKey, setReloadKey] = useState(0);
  const server = useMemo(() => ({
    model: 'stock_valuation_layer',
    mapRecord: layerRow,
    sortFields: LAYER_SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [reloadKey, activeCompanyId]);

  return (
    <DynamicListView
      config={layersConfig}
      data={NO_ROWS}
      server={server}
      onRefresh={() => setReloadKey((key) => key + 1)}
      breadcrumbs={[{ label: 'Inventory' }, { label: 'Valuation Layers' }]}
    />
  );
}

// ---------------------------------------------------------------- Inventory Periods
const periodsConfig = {
  title: 'Inventory Periods',
  registryModel: 'inventory_period',
  subtitle: 'Closed periods are frozen: nothing can be dated in them',
  primaryKey: 'id',
  createButtonText: 'New Period',
  searchFilters: [
    { key: 'open', label: 'Open', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'open' }] } },
    { key: 'closed', label: 'Closed', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'closed' }] } },
  ],
  columns: [
    { field: 'name', headerName: 'Period', flex: 1, sortable: true },
    { field: 'date_from', headerName: 'From', width: 120, sortable: true },
    { field: 'date_to', headerName: 'To', width: 120, sortable: true },
    { field: 'state_label', headerName: 'Status', width: 110, type: 'chip', chipColors: { Open: 'success', Closing: 'warning', Closed: 'default' } },
    { field: 'closed_label', headerName: 'Closed On', width: 150 },
    { field: 'reopen_reason', headerName: 'Last Reopen Reason', flex: 1 },
  ],
};
const periodRow = (p) => ({
  ...p,
  state_label: PERIOD_STATES[p.state] || p.state,
  closed_label: p.state === 'closed' ? formatDateTime(p.closed_at) : '',
});

export function InventoryPeriods() {
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const { can } = useAuth();
  const [dialog, setDialog] = useState(null);   // {mode: 'create' | 'manage', period, date_from, date_to, name, reason}
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loadData = useCallback(() => setReloadKey((key) => key + 1), []);
  const server = useMemo(() => ({
    model: 'inventory_period',
    mapRecord: periodRow,
    sortFields: { state_label: 'state', closed_label: 'closed_at' },
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [reloadKey, activeCompanyId]);

  const run = async (action, message) => {
    setBusy(true);
    setDialogError(null);
    try {
      await action();
      notify.success(message);
      setDialog(null);
      loadData();
    } catch (err) {
      setDialogError(errorText(err, 'The action was refused.'));
    } finally {
      setBusy(false);
    }
  };

  const create = () => {
    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const last = new Date(today.getFullYear(), today.getMonth(), 0);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    setDialogError(null);
    setDialog({ mode: 'create', name: '', date_from: iso(first), date_to: iso(last) });
  };

  const period = dialog?.period;
  return (
    <Box>
      <DynamicListView
        config={{ ...periodsConfig, readOnly: !can('inventory_period', 'create') }}
        data={NO_ROWS}
        server={server}
        onRowClick={(row) => { setDialogError(null); setDialog({ mode: 'manage', period: row, reason: '' }); }}
        onCreateClick={create}
        onRefresh={loadData}
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Inventory Periods' }]}
      />
      {dialog?.mode === 'create' && (
        <ActionDialog open title="New Inventory Period" onClose={() => setDialog(null)} busy={busy} error={dialogError}
          submitLabel="Create"
          onSubmit={() => run(() => periodService.create({
            name: dialog.name?.trim() || null, date_from: dialog.date_from, date_to: dialog.date_to,
          }), 'Period created.')}>
          <TextField size="small" label="Name (empty: from the dates)" value={dialog.name}
            onChange={(e) => setDialog((d) => ({ ...d, name: e.target.value }))} {...fieldSx} />
          <TextField size="small" type="date" label="From" value={dialog.date_from}
            onChange={(e) => setDialog((d) => ({ ...d, date_from: e.target.value }))} {...fieldSx} />
          <TextField size="small" type="date" label="To" value={dialog.date_to}
            onChange={(e) => setDialog((d) => ({ ...d, date_to: e.target.value }))} {...fieldSx} />
        </ActionDialog>
      )}
      {dialog?.mode === 'manage' && period && (
        <Dialog open onClose={busy ? undefined : () => setDialog(null)} maxWidth="xs" fullWidth>
          <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>
            {period.name} · {PERIOD_STATES[period.state]}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: '8px !important' }}>
            {dialogError && <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{dialogError}</Alert>}
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
              {period.date_from} – {period.date_to}
            </Typography>
            {period.state === 'open' ? (
              <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
                Closing freezes the period: the quantity and value of every product are kept as of its last day, and no
                stock operation, revaluation or landed cost can be dated in it.
              </Typography>
            ) : (
              <TextField size="small" label="Reason for reopening" required multiline minRows={2} value={dialog.reason}
                onChange={(e) => setDialog((d) => ({ ...d, reason: e.target.value }))} {...fieldSx} />
            )}
          </DialogContent>
          <DialogActions>
            {period.state === 'open' && can('inventory_period', 'delete') && (
              <Button size="small" color="error" sx={{ ...actionSx, mr: 'auto' }} disabled={busy}
                onClick={() => window.confirm(`Delete ${period.name}?`) && run(() => periodService.delete(period.id), 'Period deleted.')}>
                Delete
              </Button>
            )}
            <Button size="small" sx={actionSx} onClick={() => setDialog(null)} disabled={busy}>Close</Button>
            {can('inventory_period', 'approve') && period.state === 'open' && (
              <Button size="small" variant="contained" sx={actionSx} disabled={busy}
                startIcon={busy ? <CircularProgress size={12} /> : <LockOutlined sx={{ fontSize: 18 }} />}
                onClick={() => run(() => periodService.close(period.id), 'Period closed.')}>
                Close Period
              </Button>
            )}
            {can('inventory_period', 'approve') && period.state === 'closed' && (
              <Button size="small" variant="contained" color="warning" sx={actionSx} disabled={busy}
                startIcon={busy ? <CircularProgress size={12} /> : <LockOpenOutlined sx={{ fontSize: 18 }} />}
                onClick={() => run(() => periodService.reopen(period.id, dialog.reason), 'Period reopened.')}>
                Reopen
              </Button>
            )}
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
}

export { ActionDialog };
