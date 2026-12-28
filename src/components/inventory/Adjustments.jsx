import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Grid, IconButton, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import {
  AddOutlined, CancelOutlined, DeleteOutline, FactCheckOutlined, PlayArrowOutlined, VerifiedOutlined,
} from '@mui/icons-material';
import { DynamicListView, FormView, Many2oneField } from '../common';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { adjustmentService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import {
  ADJUSTMENT_STATES, ADJUSTMENT_STATE_COLORS, StateBar, actionSx, cellSx, errorText, fmtQty, headCellSx, stockDomains, sumQty,
  useStockLookups,
} from './stockShared';

/**
 * Inventory > Inventory Adjustments (physical counts). Backend: api/stock.py /stock/adjustment/*,
 * services/stock/operations.py. INVENTORY_WORKFLOW.md "Inventory adjustments".
 *
 *   Draft     choose the warehouse or location (and optionally the products to count)
 *   Counting  Start Counting lists what is on hand; enter the counted quantities (a difference needs a
 *             reason or a note)
 *   Apply     posts the differences against Virtual Locations/Inventory adjustment; above the approval
 *             threshold (settings) it waits for a manager's Approve first
 */
const STEPS = ['draft', 'counting', 'done'];
const EDITABLE = ['draft', 'counting'];

const listConfig = {
  title: 'Inventory Adjustments',
  registryModel: 'stock_inventory_adjustment',
  subtitle: 'Physical counts and stock corrections',
  primaryKey: 'id',
  createButtonText: 'New Count',
  searchFilters: [
    { key: 'open', label: 'In Progress', group: 'state', domain: { match: 'any', conditions: ['draft', 'counting'].map((value) => ({ field: 'state', operator: '=', value })) } },
    { key: 'approve', label: 'Waiting Approval', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'to_approve' }] } },
    { key: 'done', label: 'Done', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'done' }] } },
  ],
  columns: [
    { field: 'name', headerName: 'Reference', width: 150, sortable: true },
    { field: 'warehouse_name', headerName: 'Warehouse', flex: 1 },
    { field: 'location_name', headerName: 'Location', flex: 1.2 },
    { field: 'line_count', headerName: 'Lines', width: 80 },
    { field: 'date_done_label', headerName: 'Done On', width: 140, sortable: true },
    { field: 'state_label', headerName: 'Status', width: 140, type: 'chip', chipColors: ADJUSTMENT_STATE_COLORS },
  ],
};
const SORT_FIELDS = { date_done_label: 'date_done', state_label: 'state' };

/** A server row shaped for the columns (line_count: computed on the server, models/stock.py). */
const mapRecord = (a) => ({
  ...a,
  warehouse_name: a.warehouse_id__display || '',
  location_name: a.location_id__display || '',
  date_done_label: formatDateTime(a.date_done),
  state_label: ADJUSTMENT_STATES[a.state] || a.state,
});

const lineOf = (l) => ({
  ...l,
  counted_qty: l.counted_qty === null || l.counted_qty === undefined ? '' : fmtQty(l.counted_qty).replace(/,/g, ''),
  reason_id: l.reason_id || '',
  note: l.note || '',
});

function AdjustmentForm({ record, lookups, records, onNavigateRecord, onNew, onBack, onSaved, onDeleted }) {
  const notify = useNotify();
  const { can } = useAuth();
  const isNew = !record?.id;
  const state = record?.state || 'draft';
  const editable = EDITABLE.includes(state);
  const [header, setHeader] = useState({ warehouse_id: '', location_id: '', accounting_date: '', note: '' });
  const [lines, setLines] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setHeader({
      warehouse_id: record?.warehouse_id || '', location_id: record?.location_id || '',
      accounting_date: record?.accounting_date || '', note: record?.note || '',
    });
    setLines((record?.line_ids || []).map(lineOf));
    setDirty(false);
    setError(null);
  }, [record]);

  const canWrite = can('stock_inventory_adjustment', isNew ? 'create' : 'write');
  const changeLine = (index, key, value) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, [key]: value, _dirty: true } : l)));
    setDirty(true);
  };

  const linePayload = (l) => ({
    ...(l.id ? { id: l.id } : { product_id: Number(l.product_id), location_id: l.location_id ? Number(l.location_id) : null,
      lot_id: l.lot_id ? Number(l.lot_id) : null }),
    counted_qty: l.counted_qty === '' ? null : l.counted_qty,
    reason_id: l.reason_id ? Number(l.reason_id) : null,
    note: l.note?.trim() || null,
  });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let saved;
      if (isNew) {
        saved = await adjustmentService.create({
          warehouse_id: header.warehouse_id ? Number(header.warehouse_id) : null,
          location_id: header.location_id ? Number(header.location_id) : null,
          accounting_date: header.accounting_date || null,
          note: header.note?.trim() || null,
          line_ids: lines.filter((l) => l.product_id).map(linePayload),
        });
      } else {
        const changed = lines.filter((l) => (l._dirty || !l.id) && l.product_id);
        saved = changed.length ? await adjustmentService.setLines(record.id, changed.map(linePayload)) : record;
      }
      setDirty(false);
      onSaved(saved, isNew);
      return saved;
    } catch (err) {
      setError(errorText(err, 'The adjustment could not be saved.'));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const run = async (name, action, message) => {
    setBusy(name);
    setError(null);
    try {
      const current = dirty ? await save() : record;
      onSaved(await action(current), false);
      if (message) notify.success(message);
    } catch (err) {
      if (err?.message) setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${record.name}?`)) return;
    try {
      await adjustmentService.delete(record.id);
      notify.success('Adjustment deleted.');
      onDeleted();
    } catch (err) {
      setError(errorText(err, 'The adjustment could not be deleted.'));
    }
  };

  const spinner = (name) => (busy === name ? <CircularProgress size={12} /> : null);
  const buttons = !isNew && (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
      {state === 'draft' && canWrite && (
        <Button size="small" variant="contained" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('start') || <PlayArrowOutlined sx={{ fontSize: 18 }} />}
          onClick={() => run('start', (c) => adjustmentService.start(c.id), 'Counting started.')}>
          Start Counting
        </Button>
      )}
      {state === 'counting' && can('stock_inventory_adjustment', 'validate') && (
        <Button size="small" variant="contained" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('apply') || <FactCheckOutlined sx={{ fontSize: 18 }} />}
          onClick={() => run('apply', (c) => adjustmentService.apply(c.id), 'Adjustment applied.')}>
          Apply
        </Button>
      )}
      {state === 'to_approve' && can('stock_inventory_adjustment', 'approve') && (
        <Button size="small" variant="contained" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('approve') || <VerifiedOutlined sx={{ fontSize: 18 }} />}
          onClick={() => run('approve', (c) => adjustmentService.approve(c.id), 'Adjustment approved and applied.')}>
          Approve
        </Button>
      )}
      {!['done', 'cancel'].includes(state) && can('stock_inventory_adjustment', 'cancel') && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('cancel') || <CancelOutlined sx={{ fontSize: 18 }} />}
          onClick={() => window.confirm('Cancel this count? Nothing is posted.')
            && run('cancel', (c) => adjustmentService.cancel(c.id), 'Adjustment cancelled.')}>
          Cancel
        </Button>
      )}
      {['draft', 'cancel'].includes(state) && can('stock_inventory_adjustment', 'delete') && (
        <Button size="small" color="error" sx={actionSx} onClick={remove} startIcon={<DeleteOutline sx={{ fontSize: 18 }} />}>
          Delete
        </Button>
      )}
      <StateBar steps={STEPS} labels={ADJUSTMENT_STATES} state={state} />
    </Box>
  );

  const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
  const totalValue = sumQty(lines.map((l) => l.value_difference || '0'));
  const showValues = state === 'done' || state === 'to_approve' || state === 'approved';

  return (
    <FormView
      parentLabel="Inventory Adjustments"
      onBack={onBack}
      recordName={isNew ? 'New Count' : record.name}
      onNew={onNew}
      records={records}
      currentIndex={isNew ? -1 : records.findIndex((r) => r.id === record.id)}
      onNavigateRecord={onNavigateRecord}
      isDirty={dirty}
      saving={saving}
      disabled={!canWrite || !editable}
      onSave={() => save().catch(() => {})}
      onDiscard={() => { setLines((record?.line_ids || []).map(lineOf)); setDirty(false); }}
      error={error}
      extraRightSlot={buttons}
      record={isNew ? null : record}
      model="stock_inventory_adjustment"
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12} md={4}>
          <Many2oneField label="Warehouse" model="warehouse" value={header.warehouse_id} disabled={!isNew}
            onChange={(id) => { setHeader((h) => ({ ...h, warehouse_id: id })); setDirty(true); }} />
        </Grid>
        <Grid item xs={12} md={4}>
          <Many2oneField label="Location (empty: the warehouse stock)" model="location" domain={stockDomains.internalLocations}
            value={header.location_id} disabled={!isNew}
            onChange={(id) => { setHeader((h) => ({ ...h, location_id: id })); setDirty(true); }} />
        </Grid>
        <Grid item xs={12} md={4}>
          <TextField label="Accounting Date" type="date" size="small" fullWidth value={header.accounting_date} disabled={!isNew}
            onChange={(e) => { setHeader((h) => ({ ...h, accounting_date: e.target.value })); setDirty(true); }} {...fieldSx} />
        </Grid>
        {!isNew && record.date_done && (
          <Grid item xs={12}>
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>Done on {formatDateTime(record.date_done)}</Typography>
          </Grid>
        )}
      </Grid>

      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--text-primary)', mt: 2.5, mb: 1 }}>Counted Quantities</Typography>
      <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableRow>
              <TableCell sx={{ ...headCellSx, minWidth: 200 }}>Product</TableCell>
              <TableCell sx={{ ...headCellSx, minWidth: 160 }}>Location</TableCell>
              <TableCell sx={{ ...headCellSx, width: 130 }}>Lot / Serial</TableCell>
              <TableCell sx={{ ...headCellSx, width: 100 }} align="right">On Hand</TableCell>
              <TableCell sx={{ ...headCellSx, width: 110 }} align="right">Counted</TableCell>
              <TableCell sx={{ ...headCellSx, width: 100 }} align="right">Difference</TableCell>
              {showValues && <TableCell sx={{ ...headCellSx, width: 110 }} align="right">Value</TableCell>}
              <TableCell sx={{ ...headCellSx, minWidth: 150 }}>Reason</TableCell>
              <TableCell sx={{ ...headCellSx, minWidth: 140 }}>Note</TableCell>
              <TableCell sx={{ width: 40 }} />
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} align="center" sx={{ ...cellSx, py: 3, color: 'var(--text-muted)' }}>
                  {state === 'draft' ? 'Start Counting lists what is on hand, or add the products to count.' : 'No lines.'}
                </TableCell>
              </TableRow>
            )}
            {lines.map((line, index) => {
              const isAdded = !line.id;
              const product = lookups.byId.products.get(Number(line.product_id));
              const tracked = product?.tracking && product.tracking !== 'none';
              const difference = line.counted_qty === '' ? '' : sumQty([line.counted_qty, `-${line.theoretical_qty || '0'}`.replace('--', '')]);
              return (
                <TableRow key={line.id || `new-${index}`} hover>
                  <TableCell sx={cellSx}>
                    {isAdded && editable ? (
                      <Many2oneField inline model="product" domain={stockDomains.products} value={line.product_id}
                        selectedLabel={lookups.name.product(line.product_id) || undefined}
                        onChange={(id) => changeLine(index, 'product_id', id)} />
                    ) : lookups.name.product(line.product_id)}
                  </TableCell>
                  <TableCell sx={cellSx}>
                    {isAdded && editable ? (
                      <Many2oneField inline model="location" domain={stockDomains.internalLocations} value={line.location_id}
                        selectedLabel={lookups.name.location(line.location_id) || undefined}
                        onChange={(id) => changeLine(index, 'location_id', id)} />
                    ) : lookups.name.location(line.location_id)}
                  </TableCell>
                  <TableCell sx={cellSx}>
                    {isAdded && editable && tracked ? (
                      <Many2oneField inline model="stock_lot" domain={stockDomains.lotsOf(line.product_id)} value={line.lot_id}
                        selectedLabel={lookups.name.lot(line.lot_id) || undefined}
                        onChange={(id) => changeLine(index, 'lot_id', id)} />
                    ) : lookups.name.lot(line.lot_id)}
                  </TableCell>
                  <TableCell sx={cellSx} align="right">{isAdded ? '' : fmtQty(line.theoretical_qty)}</TableCell>
                  <TableCell sx={cellSx} align="right">
                    {editable && canWrite ? (
                      <TextField variant="standard" value={line.counted_qty}
                        onChange={(e) => changeLine(index, 'counted_qty', e.target.value)}
                        inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                    ) : fmtQty(line.counted_qty)}
                  </TableCell>
                  <TableCell sx={{ ...cellSx, color: String(difference).startsWith('-') ? 'var(--danger-text)' : 'var(--success-text)' }} align="right">
                    {isAdded || line.counted_qty === '' ? '' : fmtQty(state === 'done' ? line.difference_qty : difference)}
                  </TableCell>
                  {showValues && <TableCell sx={cellSx} align="right">{fmtQty(line.value_difference)}</TableCell>}
                  <TableCell sx={cellSx}>
                    {editable && canWrite ? (
                      <Many2oneField inline model="stock_adjustment_reason" domain={stockDomains.reasons('adjustment')} value={line.reason_id}
                        selectedLabel={lookups.name.reason(line.reason_id) || undefined}
                        onChange={(id) => changeLine(index, 'reason_id', id)} />
                    ) : lookups.name.reason(line.reason_id)}
                  </TableCell>
                  <TableCell sx={cellSx}>
                    {editable && canWrite ? (
                      <TextField variant="standard" fullWidth value={line.note} onChange={(e) => changeLine(index, 'note', e.target.value)}
                        InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                    ) : line.note}
                  </TableCell>
                  <TableCell sx={cellSx}>
                    {isAdded && (
                      <IconButton size="small" onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}>
                        <DeleteOutline sx={{ fontSize: 18 }} />
                      </IconButton>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      {editable && canWrite && (
        <Button size="small" sx={{ ...actionSx, mt: 1 }} startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
          onClick={() => { setLines((prev) => [...prev, { product_id: '', location_id: header.location_id || '', lot_id: '', counted_qty: '', reason_id: '', note: '' }]); setDirty(true); }}>
          Add a product
        </Button>
      )}
      {showValues && (
        <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)', mt: 1, textAlign: 'right' }}>
          Total value difference: <strong>{fmtQty(totalValue)}</strong>
        </Typography>
      )}
      {state === 'to_approve' && (
        <Alert severity="warning" sx={{ mt: 1.5, fontSize: 'var(--font-sm)' }}>
          The value of the differences is above the approval threshold: a manager must approve before the stock changes.
        </Alert>
      )}
    </FormView>
  );
}

export default function Adjustments() {
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const [data, setData] = useState([]);
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  const server = useMemo(() => ({
    model: 'stock_inventory_adjustment',
    mapRecord,
    sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [reloadKey, activeCompanyId]);

  /** Opens an adjustment with its lines (list rows have none). */
  const open = async (row) => {
    if (!row) {
      setSelected(null);
      setViewMode('form');
      return;
    }
    try {
      setSelected(await adjustmentService.getById(row.id));
      setViewMode('form');
    } catch (err) {
      notify.error(errorText(err, 'The adjustment could not be opened.'));
    }
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    refresh();
  };
  // An adjustment opened by its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord: selected, data, onOpen: open, onClose: close,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

  if (viewMode === 'form') {
    return (
      <AdjustmentForm
        record={selected}
        lookups={lookups}
        records={data}
        onNavigateRecord={open}
        onNew={() => open(null)}
        onBack={close}
        onDeleted={close}
        onSaved={(saved, created) => {
          setSelected(saved);
          if (created) notify.success('Adjustment created.');
          refresh();
        }}
      />
    );
  }

  return (
    <DynamicListView
      config={listConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      onRowClick={open}
      onCreateClick={() => open(null)}
      onRefresh={refresh}
      breadcrumbs={[{ label: 'Inventory' }, { label: 'Inventory Adjustments' }]}
    />
  );
}
