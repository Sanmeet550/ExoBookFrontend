import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Grid, IconButton, MenuItem, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { AddOutlined, CancelOutlined, DeleteOutline, PublishOutlined } from '@mui/icons-material';
import { DynamicListView, FormView, Many2manyField } from '../common';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { searchService } from '../../services/searchService';
import { landedCostService } from '../../services/resources/valuationService';
import {
  StateBar, actionSx, cellSx, errorText, fmtQty, headCellSx, sumQty, useSearchIds, useStockLookups,
} from './stockShared';

/**
 * Inventory > Landed Costs: freight, customs, insurance ... added to the cost of received goods.
 * Backend: api/valuation.py /valuation/landed-cost/*, services/valuation/operations.py.
 * INVENTORY_VALUATION_LOGIC.md "Landed costs".
 *
 *   Draft    choose the done receipts and the cost lines (each with its split method)
 *   Post     splits every line over the receipts' moves; the share of goods still on hand is added to the
 *            stock value, the share already sold goes to cost of goods sold. A posted landed cost is final:
 *            correct it with another landed cost.
 */
const STATES = { draft: 'Draft', posted: 'Posted', cancel: 'Cancelled' };
const STATE_COLORS = { Draft: 'default', Posted: 'success', Cancelled: 'error' };
const COST_TYPES = [['freight', 'Freight'], ['customs', 'Customs'], ['insurance', 'Insurance'], ['transport', 'Transportation'],
  ['handling', 'Handling'], ['other', 'Other']];
const SPLITS = [['by_current_cost', 'By current cost'], ['by_quantity', 'By quantity'], ['equal', 'Equal'],
  ['by_weight', 'By weight'], ['by_volume', 'By volume']];
const label = (pairs, key) => (pairs.find(([k]) => k === key) || [key, key])[1];

const listConfig = {
  title: 'Landed Costs',
  registryModel: 'stock_landed_cost',
  subtitle: 'Additional costs of received goods',
  primaryKey: 'id',
  createButtonText: 'New Landed Cost',
  searchFilters: [
    { key: 'draft', label: 'Draft', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'draft' }] } },
    { key: 'posted', label: 'Posted', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'posted' }] } },
  ],
  columns: [
    { field: 'name', headerName: 'Reference', width: 150, sortable: true },
    { field: 'date', headerName: 'Date', width: 120, sortable: true },
    { field: 'vendor_reference', headerName: 'Vendor Reference', width: 150 },
    { field: 'receipts_label', headerName: 'Receipts', flex: 1.2 },
    { field: 'amount_label', headerName: 'Amount', width: 130, align: 'right' },
    { field: 'state_label', headerName: 'Status', width: 110, type: 'chip', chipColors: STATE_COLORS },
  ],
};
const SORT_FIELDS = { state_label: 'state' };

const emptyLine = () => ({ name: '', cost_type: 'freight', split_method: 'by_current_cost', price_unit: '' });
const headerOf = (r) => ({
  date: r?.date || new Date().toISOString().slice(0, 10), accounting_date: r?.accounting_date || '',
  vendor_reference: r?.vendor_reference || '', description: r?.description || '', picking_ids: r?.picking_ids || [],
});

function LandedCostForm({ record, receiptDomain, lookups, records, onNavigateRecord, onNew, onBack, onSaved, onDeleted }) {
  const notify = useNotify();
  const { can } = useAuth();
  const isNew = !record?.id;
  const state = record?.state || 'draft';
  const editable = state === 'draft';
  const [header, setHeader] = useState(headerOf(record));
  const [lines, setLines] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setHeader(headerOf(record));
    setLines((record?.line_ids || []).map((l) => ({ ...l, price_unit: fmtQty(l.price_unit).replace(/,/g, '') })));
    setDirty(false);
    setError(null);
  }, [record]);

  const canWrite = can('stock_landed_cost', isNew ? 'create' : 'write') && editable;
  const change = (key, value) => { setHeader((h) => ({ ...h, [key]: value })); setDirty(true); };
  const changeLine = (index, key, value) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, [key]: value } : l)));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        date: header.date || null, accounting_date: header.accounting_date || null,
        vendor_reference: header.vendor_reference?.trim() || null, description: header.description?.trim() || null,
        picking_ids: header.picking_ids,
        line_ids: lines.filter((l) => l.name?.trim() || l.price_unit !== '').map((l) => ({
          name: l.name, cost_type: l.cost_type, split_method: l.split_method, price_unit: l.price_unit || '0',
        })),
      };
      const saved = isNew ? await landedCostService.create(payload) : await landedCostService.update(record.id, payload);
      setDirty(false);
      onSaved(saved, isNew);
      return saved;
    } catch (err) {
      setError(errorText(err, 'The landed cost could not be saved.'));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const run = async (name, action, message) => {
    setBusy(name);
    setError(null);
    try {
      const current = dirty || isNew ? await save() : record;
      onSaved(await action(current), false);
      notify.success(message);
    } catch (err) {
      if (err?.message) setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${record.name}?`)) return;
    try {
      await landedCostService.delete(record.id);
      notify.success('Landed cost deleted.');
      onDeleted();
    } catch (err) {
      setError(errorText(err, 'The landed cost could not be deleted.'));
    }
  };

  const spinner = (name) => (busy === name ? <CircularProgress size={12} /> : null);
  const buttons = (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
      {editable && can('stock_landed_cost', 'validate') && (
        <Button size="small" variant="contained" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('post') || <PublishOutlined sx={{ fontSize: 15 }} />}
          onClick={() => window.confirm('Post this landed cost? It is added to the stock value and cannot be changed afterwards.')
            && run('post', (c) => landedCostService.post(c.id), 'Landed cost posted.')}>
          Post
        </Button>
      )}
      {!isNew && editable && can('stock_landed_cost', 'cancel') && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('cancel') || <CancelOutlined sx={{ fontSize: 15 }} />}
          onClick={() => run('cancel', (c) => landedCostService.cancel(c.id), 'Landed cost cancelled.')}>
          Cancel
        </Button>
      )}
      {!isNew && state !== 'posted' && can('stock_landed_cost', 'delete') && (
        <Button size="small" color="error" sx={actionSx} onClick={remove} startIcon={<DeleteOutline sx={{ fontSize: 15 }} />}>
          Delete
        </Button>
      )}
      <StateBar steps={['draft', 'posted']} labels={STATES} state={state} />
    </Box>
  );

  const fieldSx = { InputProps: { sx: { fontSize: '0.75rem' } }, InputLabelProps: { shrink: true, sx: { fontSize: '0.75rem' } } };
  const total = sumQty(lines.map((l) => l.price_unit || '0'));
  const lineName = new Map((record?.line_ids || []).map((l) => [l.id, l.name]));

  return (
    <FormView
      parentLabel="Landed Costs"
      onBack={onBack}
      recordName={isNew ? 'New Landed Cost' : record.name}
      onNew={onNew}
      records={records}
      currentIndex={isNew ? -1 : records.findIndex((r) => r.id === record.id)}
      onNavigateRecord={onNavigateRecord}
      isDirty={dirty}
      saving={saving}
      disabled={!canWrite}
      onSave={() => save().catch(() => {})}
      onDiscard={() => { setHeader(headerOf(record)); setLines((record?.line_ids || []).map((l) => ({ ...l }))); setDirty(false); }}
      error={error}
      extraRightSlot={buttons}
      record={isNew ? null : record}
      model="stock_landed_cost"
    >
      <Grid container spacing={2}>
        <Grid item xs={12} md={3}>
          <TextField label="Date" type="date" size="small" fullWidth value={header.date} disabled={!canWrite}
            onChange={(e) => change('date', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} md={3}>
          <TextField label="Accounting Date (empty: the date)" type="date" size="small" fullWidth value={header.accounting_date}
            disabled={!canWrite} onChange={(e) => change('accounting_date', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField label="Vendor Reference" size="small" fullWidth value={header.vendor_reference} disabled={!canWrite}
            onChange={(e) => change('vendor_reference', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12}>
          <Many2manyField label="Receipts (done)" model="stock_picking" domain={receiptDomain} disabled={!canWrite}
            value={header.picking_ids} onChange={(ids) => change('picking_ids', ids.map(Number))} />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Description" size="small" fullWidth multiline value={header.description} disabled={!canWrite}
            onChange={(e) => change('description', e.target.value)} {...fieldSx} />
        </Grid>
      </Grid>

      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: '#0F172A', mt: 2.5, mb: 1 }}>Costs</Typography>
      <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: '#F8FAFC' }}>
            <TableRow>
              <TableCell sx={{ ...headCellSx, minWidth: 200 }}>Description</TableCell>
              <TableCell sx={{ ...headCellSx, width: 150 }}>Type</TableCell>
              <TableCell sx={{ ...headCellSx, width: 170 }}>Split</TableCell>
              <TableCell sx={{ ...headCellSx, width: 130 }} align="right">Amount</TableCell>
              <TableCell sx={{ width: 40 }} />
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} align="center" sx={{ ...cellSx, py: 3, color: '#94A3B8' }}>Add the costs to split.</TableCell>
              </TableRow>
            )}
            {lines.map((line, index) => (
              <TableRow key={line.id || `new-${index}`} hover>
                <TableCell sx={cellSx}>
                  {canWrite ? (
                    <TextField variant="standard" fullWidth value={line.name} onChange={(e) => changeLine(index, 'name', e.target.value)}
                      InputProps={{ sx: { fontSize: '0.75rem' } }} />
                  ) : line.name}
                </TableCell>
                <TableCell sx={cellSx}>
                  {canWrite ? (
                    <TextField select variant="standard" fullWidth value={line.cost_type} onChange={(e) => changeLine(index, 'cost_type', e.target.value)}
                      InputProps={{ sx: { fontSize: '0.75rem' } }}>
                      {COST_TYPES.map(([k, v]) => <MenuItem key={k} value={k} sx={{ fontSize: '0.75rem' }}>{v}</MenuItem>)}
                    </TextField>
                  ) : label(COST_TYPES, line.cost_type)}
                </TableCell>
                <TableCell sx={cellSx}>
                  {canWrite ? (
                    <TextField select variant="standard" fullWidth value={line.split_method} onChange={(e) => changeLine(index, 'split_method', e.target.value)}
                      InputProps={{ sx: { fontSize: '0.75rem' } }}>
                      {SPLITS.map(([k, v]) => <MenuItem key={k} value={k} sx={{ fontSize: '0.75rem' }}>{v}</MenuItem>)}
                    </TextField>
                  ) : label(SPLITS, line.split_method)}
                </TableCell>
                <TableCell sx={cellSx} align="right">
                  {canWrite ? (
                    <TextField variant="standard" value={line.price_unit} onChange={(e) => changeLine(index, 'price_unit', e.target.value)}
                      inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: '0.75rem' } }} />
                  ) : fmtQty(line.price_unit)}
                </TableCell>
                <TableCell sx={cellSx}>
                  {canWrite && (
                    <IconButton size="small" onClick={() => { setLines((prev) => prev.filter((_, i) => i !== index)); setDirty(true); }}>
                      <DeleteOutline sx={{ fontSize: 16 }} />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
        {canWrite ? (
          <Button size="small" sx={actionSx} startIcon={<AddOutlined sx={{ fontSize: 15 }} />}
            onClick={() => { setLines((prev) => [...prev, emptyLine()]); setDirty(true); }}>
            Add a cost
          </Button>
        ) : <span />}
        <Typography sx={{ fontSize: '0.75rem', color: '#475569' }}>Total: <strong>{fmtQty(total)}</strong></Typography>
      </Box>

      {state === 'posted' && (
        <>
          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: '#0F172A', mt: 2.5, mb: 1 }}>Split</Typography>
          <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5 }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#F8FAFC' }}>
                <TableRow>
                  <TableCell sx={headCellSx}>Cost</TableCell>
                  <TableCell sx={headCellSx}>Product</TableCell>
                  <TableCell sx={headCellSx} align="right">Quantity</TableCell>
                  <TableCell sx={headCellSx} align="right">Former Cost</TableCell>
                  <TableCell sx={headCellSx} align="right">Additional Cost</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(record.adjustment_ids || []).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell sx={cellSx}>{lineName.get(a.cost_line_id) || ''}</TableCell>
                    <TableCell sx={cellSx}>{lookups.name.product(a.product_id)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(a.quantity)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(a.former_cost)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(a.additional_cost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <Alert severity="info" sx={{ mt: 1.5, fontSize: '0.7rem' }}>
            The share of goods still in stock was added to their value (Valuation Layers: Landed Cost); the share already
            sold goes to cost of goods sold. To correct a posted landed cost, add another one.
          </Alert>
        </>
      )}
    </FormView>
  );
}

export default function LandedCosts() {
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const [data, setData] = useState([]);
  const [receiptNames, setReceiptNames] = useState(() => new Map()); // picking id -> name, for the page shown
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  // Receipts that can carry landed costs: done transfers of the incoming operation types.
  const incomingTypes = useSearchIds('stock_picking_type', [['code', '=', 'incoming']]);
  const receiptDomain = useMemo(() => [['picking_type_id', 'in', incomingTypes.ids], ['state', '=', 'done']], [incomingTypes.ids]);

  const mapRecord = useCallback((c) => ({
    ...c,
    receipts_label: (c.picking_ids || []).map((id) => receiptNames.get(id) || `#${id}`).join(', '),
    amount_label: fmtQty(c.amount_total),
    state_label: STATES[c.state] || c.state,
  }), [receiptNames]);
  const server = useMemo(() => ({
    model: 'stock_landed_cost',
    mapRecord,
    sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [mapRecord, reloadKey, activeCompanyId]);

  // Names of the receipts of the page (picking_ids come as ids).
  const pageIds = [...new Set(data.flatMap((c) => c.picking_ids || []))].filter((id) => !receiptNames.has(id)).join(',');
  useEffect(() => {
    if (!pageIds) return;
    searchService.names('stock_picking', pageIds.split(',').map(Number))
      .then((names) => setReceiptNames(new Map(names)))
      .catch(() => {});
  }, [pageIds]);

  /** Opens a landed cost with its lines (list rows have none). */
  const open = async (row) => {
    if (!row) {
      setSelected(null);
      setViewMode('form');
      return;
    }
    try {
      setSelected(await landedCostService.getById(row.id));
      setViewMode('form');
    } catch (err) {
      notify.error(errorText(err, 'The landed cost could not be opened.'));
    }
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    refresh();
  };
  // A landed cost opened by its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord: selected, data, onOpen: open, onClose: close,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

  if (viewMode === 'form') {
    return (
      <LandedCostForm
        record={selected}
        receiptDomain={receiptDomain}
        lookups={lookups}
        records={data}
        onNavigateRecord={open}
        onNew={() => open(null)}
        onBack={close}
        onDeleted={close}
        onSaved={(saved, created) => {
          setSelected(saved);
          if (created) notify.success('Landed cost created.');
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
      breadcrumbs={[{ label: 'Inventory' }, { label: 'Landed Costs' }]}
    />
  );
}
