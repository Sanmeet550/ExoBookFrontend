import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid,
  IconButton, Link, Menu, MenuItem, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs,
  TextField, Typography,
} from '@mui/material';
import {
  AccountBalanceOutlined, AddOutlined, CalculateOutlined, CancelOutlined, CheckCircleOutline, DeleteOutline,
  LocalShippingOutlined, ReceiptLongOutlined, ReplayOutlined, SwapHorizOutlined, UndoOutlined,
} from '@mui/icons-material';
import { DynamicListView, FormView, Many2manyField, Many2oneField } from '../common';
import CornerRibbon from '../common/CornerRibbon';
import SmartButton from '../common/SmartButton';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { searchService } from '../../services/searchService';
import { configService } from '../../services/resources/configService';
import { landedCostService } from '../../services/resources/valuationService';
import {
  landedCostFilter, openInvoices, openJournalEntry, openTransfer,
} from '../../navigation/recordLinks';
import {
  StateBar, actionSx, cellSx, fmtQty, headCellSx, sumQty, useSearchIds, useStockLookups,
} from './stockShared';
import {
  COST_TYPES, SPLITS, STATES, STATE_COLORS, STATE_STEPS, actionsFor, errorMessage, groupReceipts, labelOf, validationBlocker,
  lineSubtotal, linePayload,
} from './landedCostShared';

/**
 * Inventory > Operations > Landed Costs: freight, customs, insurance ... added to the cost of received goods.
 * Backend: api/valuation.py /valuation/landed-cost/*, services/valuation/landed_costs.py; LANDED_COSTS.md.
 *
 *   Draft      choose the done receipts and the additional cost lines (each with its split method)
 *   Compute    splits every line over the receipts' products (nothing is posted): Valuation Adjustments tab
 *   Validate   adds the landed cost valuation layers (share still on hand -> stock value, share already sold ->
 *              cost of goods sold) and posts the journal entry Dr Stock / Cr Landed Costs to Invoice
 *   Reverse    a validated landed cost is never edited: a new draft with the opposite amounts corrects it
 */
const listConfig = {
  title: 'Landed Costs',
  registryModel: 'stock_landed_cost',
  subtitle: 'Additional costs of received goods',
  primaryKey: 'id',
  createButtonText: 'New',
  searchFilters: [
    { key: 'draft', label: 'Draft', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'draft' }] } },
    { key: 'computed', label: 'Computed', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'computed' }] } },
    { key: 'posted', label: 'Validated', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'posted' }] } },
    { key: 'cancel', label: 'Cancelled', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'cancel' }] } },
  ],
  searchGroupBys: ['state', 'date', 'company_id', 'vendor_id', 'currency_id', 'vendor_bill_id'],
  columns: [
    { field: 'name', headerName: 'Reference', width: 140, sortable: true },
    { field: 'date', headerName: 'Date', width: 110, sortable: true },
    { field: 'company_label', headerName: 'Company', width: 140 },
    { field: 'vendor_label', headerName: 'Vendor', flex: 1 },
    { field: 'currency_label', headerName: 'Currency', width: 90 },
    { field: 'bill_label', headerName: 'Vendor Bill', width: 140 },
    { field: 'receipts_label', headerName: 'Receipts', flex: 1.1 },
    { field: 'amount_label', headerName: 'Total', width: 120, align: 'right' },
    { field: 'state_label', headerName: 'Status', width: 110, type: 'chip', chipColors: STATE_COLORS },
    { field: 'created_by_label', headerName: 'Created By', width: 130 },
  ],
};
const SORT_FIELDS = {
  state_label: 'state', vendor_label: 'vendor_id', company_label: 'company_id', currency_label: 'currency_id',
  bill_label: 'vendor_bill_id', amount_label: 'amount_total', created_by_label: 'create_uid',
};

// The split method comes from the chosen landed cost product (its Landed Cost Distribution Method): no default.
const emptyLine = () => ({
  product_id: '', name: '', cost_type: 'freight', split_method: '', quantity: '1', unit_price: '', discount: '', tax_ids: [],
});
const editableLine = (l) => ({
  ...l,
  product_id: l.product_id || '',
  quantity: l.quantity ?? '1',
  unit_price: l.unit_price ?? l.price_unit ?? '',
  discount: l.discount && /[1-9]/.test(String(l.discount)) ? l.discount : '',
  tax_ids: l.tax_ids || [],
});
const headerOf = (r) => ({
  date: r?.date || new Date().toISOString().slice(0, 10),
  accounting_date: r?.accounting_date || '',
  vendor_reference: r?.vendor_reference || '',
  description: r?.description || '',
  picking_ids: r?.picking_ids || [],
  vendor_id: r?.vendor_id || '',
  currency_id: r?.currency_id || '',
  vendor_bill_id: r?.vendor_bill_id || '',
  journal_id: r?.journal_id || '',   // chosen on each landed cost: never picked for the user
});
const sectionSx = { fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--text-primary)', mt: 1.5, mb: 1 };
const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
const lineInput = { InputProps: { sx: { fontSize: 'var(--font-base)' } } };
const fmtDate = (value) => (value ? String(value).slice(0, 10) : '');

/** Accounting > Configuration > Settings > Landed Costs: Enable Landed Costs, per company. */
export function useLandedSettings(companyId) {
  const [settings, setSettings] = useState({ enabled: true, ready: false });
  useEffect(() => {
    let alive = true;
    configService.resolve('landed_cost.enabled', { company_id: companyId })
      .then((r) => r?.value).catch(() => undefined)
      .then((enabled) => {
        if (!alive) return;
        setSettings({ enabled: enabled === undefined || enabled === null ? true : enabled === true || enabled === 'true', ready: true });
      });
    return () => { alive = false; };
  }, [companyId]);
  return settings;
}

/** Choose receipts among the done receipts of the company (one row per received product). */
function ReceiptPicker({ open, selected, landedCostId, partnerId, onClose, onPick }) {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [chosen, setChosen] = useState(new Set(selected));
  const [onlyVendor, setOnlyVendor] = useState(Boolean(partnerId));

  useEffect(() => { if (open) { setChosen(new Set(selected)); setOnlyVendor(Boolean(partnerId)); } }, [open, selected, partnerId]);
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      setLoading(true);
      landedCostService.eligibleReceipts({
        search: search.trim() || undefined, partner_id: onlyVendor && partnerId ? partnerId : undefined,
        landed_cost_id: landedCostId || undefined,
      })
        .then((result) => { if (alive) { setRows(Array.isArray(result) ? result : []); setError(null); } })
        .catch((err) => { if (alive) setError(errorMessage(err, 'The receipts could not be loaded.')); })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, search, onlyVendor, partnerId, landedCostId]);

  const groups = groupReceipts(rows);
  const toggle = (id) => setChosen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)' }}>Select receipts</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'flex', gap: 1, mb: 2, alignItems: 'center' }}>
          <TextField size="small" placeholder="Receipt, purchase order, vendor or product" value={search} fullWidth
            onChange={(e) => setSearch(e.target.value)} {...fieldSx} />
          {partnerId && (
            <Chip size="small" label="This vendor only" color={onlyVendor ? 'primary' : 'default'}
              variant={onlyVendor ? 'filled' : 'outlined'} onClick={() => setOnlyVendor((v) => !v)} sx={{ fontSize: 'var(--font-sm)' }} />
          )}
        </Box>
        {error && <Alert severity="error" sx={{ mb: 1, fontSize: 'var(--font-base)' }}>{error}</Alert>}
        {loading && <Box sx={{ textAlign: 'center', py: 2 }}><CircularProgress size={20} /></Box>}
        {!loading && groups.length === 0 && (
          <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-muted)', textAlign: 'center', py: 3 }}>
            No validated receipt of valued goods matches.
          </Typography>
        )}
        {groups.map((g) => (
          <Box key={g.picking_id} sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5, mb: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.5, bgcolor: 'var(--bg-app)', cursor: 'pointer' }}
              onClick={() => toggle(g.picking_id)}>
              <Checkbox size="small" checked={chosen.has(g.picking_id)} />
              <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600 }}>{g.picking_name}</Typography>
              <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>
                {[g.purchase_order_name, g.partner_name, g.warehouse_name, fmtDate(g.date_done)].filter(Boolean).join(' · ')}
              </Typography>
            </Box>
            <Table size="small">
              <TableBody>
                {g.lines.map((l) => (
                  <TableRow key={l.move_id}>
                    <TableCell sx={{ ...cellSx, pl: 6 }}>{l.product_name}{l.lot_names ? ` (${l.lot_names})` : ''}</TableCell>
                    <TableCell sx={cellSx} align="right">Received {fmtQty(l.quantity)}</TableCell>
                    <TableCell sx={cellSx} align="right">On hand {fmtQty(l.remaining_qty)}</TableCell>
                    <TableCell sx={cellSx} align="right">Value {fmtQty(l.current_value)}</TableCell>
                    <TableCell sx={cellSx} align="right">Landed {fmtQty(l.landed_cost_applied)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        ))}
      </DialogContent>
      <DialogActions>
        <Button size="small" onClick={onClose}>Discard</Button>
        <Button size="small" variant="contained" onClick={() => onPick([...chosen])}>Select ({chosen.size})</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Valuation Adjustments tab: what every received product line gets (projected when computed). */
function AdjustmentsTab({ record, lookups }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!record?.id || record.state === 'draft' || record.state === 'cancel') { setRows([]); return undefined; }
    let alive = true;
    landedCostService.adjustments(record.id)
      .then((r) => { if (alive) setRows(Array.isArray(r) ? r : []); })
      .catch((err) => { if (alive) setError(errorMessage(err, 'The adjustments could not be loaded.')); });
    return () => { alive = false; };
  }, [record]);
  if (error) return <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>;
  if (rows === null) return <CircularProgress size={18} />;
  if (!rows.length) {
    return (
      <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-muted)', py: 2 }}>
        {record?.state === 'cancel' ? 'Cancelled: nothing was added to the stock value.'
          : 'Compute the landed cost to see how it is split over the received products.'}
      </Typography>
    );
  }
  const validated = record.state === 'posted';
  return (
    <>
      <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableRow>
              {['Receipt', 'Product', 'Lots', 'Costing', 'Quantity', 'Original Value', 'Original Unit Cost', 'Additional Cost',
                'Additional / Unit', 'New Value', 'New Unit Cost', 'To Stock', 'To COGS'].map((h, i) => (
                <TableCell key={h} sx={headCellSx} align={i > 3 ? 'right' : 'left'}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.move_id} hover
                title={(r.breakdown || []).map((b) => `${b.name}: ${fmtQty(b.amount)} (${labelOf(SPLITS, b.split_method)})`).join('\n')}>
                <TableCell sx={cellSx}>
                  {r.picking_id ? <Link component="button" sx={{ fontSize: 'var(--font-base)' }} onClick={() => openTransfer(r.picking_id)}>
                    {lookups.name.picking(r.picking_id)}</Link> : ''}
                </TableCell>
                <TableCell sx={cellSx}>{lookups.name.product(r.product_id)}</TableCell>
                <TableCell sx={cellSx}>{r.lot_names || ''}</TableCell>
                <TableCell sx={cellSx}>{(r.costing_method || '').toUpperCase()}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.quantity)}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.former_cost)}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.former_unit_cost)}</TableCell>
                <TableCell sx={cellSx} align="right"><strong>{fmtQty(r.additional_cost)}</strong></TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.additional_unit_cost)}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.new_cost)}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.new_unit_cost)}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.to_stock)}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(r.to_expense)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Alert severity="info" sx={{ mt: 1.5, fontSize: 'var(--font-sm)' }}>
        {validated
          ? 'Validated: the share of goods still on hand was added to their value (valuation layers of type Landed Cost); the share already consumed or sold went to cost of goods sold.'
          : 'Computed, not posted: "To Stock" and "To COGS" are what validation would post with the stock on hand now. Hover a row for the split of each cost.'}
      </Alert>
    </>
  );
}

/** Accounting Entries tab: the journal entries the validation (and a reversal) posted. */
function EntriesTab({ record }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!record?.id || !(record.account_move_ids || []).length) { setEntries([]); return undefined; }
    let alive = true;
    landedCostService.entries(record.id)
      .then((r) => { if (alive) setEntries(Array.isArray(r) ? r : []); })
      .catch((err) => { if (alive) setError(errorMessage(err, 'The journal entries could not be loaded (Accounting access is needed).')); });
    return () => { alive = false; };
  }, [record]);
  if (error) return <Alert severity="warning" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>;
  if (entries === null) return <CircularProgress size={18} />;
  if (!entries.length) {
    return <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-muted)', py: 2 }}>The journal entry is posted on validation.</Typography>;
  }
  return entries.map((e) => (
    <Box key={e.id} sx={{ mb: 2 }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline', mb: 0.5 }}>
        <Link component="button" sx={{ fontSize: 'var(--font-base)', fontWeight: 600 }} onClick={() => openJournalEntry(e.id)}>{e.name || `#${e.id}`}</Link>
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>{[fmtDate(e.date), e.journal_name, e.ref, e.state].filter(Boolean).join(' · ')}</Typography>
      </Box>
      <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableRow>
              <TableCell sx={headCellSx}>Account</TableCell>
              <TableCell sx={headCellSx}>Label</TableCell>
              <TableCell sx={headCellSx} align="right">Debit</TableCell>
              <TableCell sx={headCellSx} align="right">Credit</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {e.lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell sx={cellSx}>{[l.account_code, l.account_name].filter(Boolean).join(' ')}</TableCell>
                <TableCell sx={cellSx}>{l.name}</TableCell>
                <TableCell sx={cellSx} align="right">{/[1-9]/.test(String(l.debit)) ? fmtQty(l.debit) : ''}</TableCell>
                <TableCell sx={cellSx} align="right">{/[1-9]/.test(String(l.credit)) ? fmtQty(l.credit) : ''}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell sx={cellSx} colSpan={2}><strong>Total</strong></TableCell>
              <TableCell sx={cellSx} align="right"><strong>{fmtQty(sumQty(e.lines.map((l) => l.debit)))}</strong></TableCell>
              <TableCell sx={cellSx} align="right"><strong>{fmtQty(sumQty(e.lines.map((l) => l.credit)))}</strong></TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  ));
}

function LandedCostForm({
  record, settings, receiptDomain, lookups, records, onNavigateRecord, onNew, onBack, onSaved, onDeleted, onOpen, breadcrumbs = [],
}) {
  const notify = useNotify();
  const { can } = useAuth();
  const { activeCompanyId } = useCompany();
  const isNew = !record?.id;
  const state = record?.state || 'draft';
  const rights = {
    write: can('stock_landed_cost', isNew ? 'create' : 'write'),
    validate: can('stock_landed_cost', 'validate'),
    cancel: can('stock_landed_cost', 'cancel'),
    delete: can('stock_landed_cost', 'delete'),
  };
  const actions = actionsFor(record || {}, rights, settings.enabled);
  const canWrite = isNew ? rights.write && settings.enabled : actions.editable;
  const [header, setHeader] = useState(headerOf(record));
  const [lines, setLines] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(0);
  const [picker, setPicker] = useState(false);
  const [products, setProducts] = useState([]);
  const [receiptMenu, setReceiptMenu] = useState(null);
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [chatterKey, setChatterKey] = useState(0);

  useEffect(() => {
    setHeader(headerOf(record));
    setLines((record?.line_ids || []).map(editableLine));
    setDirty(false);
    setError(null);
    setChatterKey((k) => k + 1);
  }, [record]);
  useEffect(() => {
    landedCostService.eligibleProducts({ limit: 200 })
      .then((rows) => setProducts(Array.isArray(rows) ? rows : []))
      .catch(() => {});
  }, [activeCompanyId]);

  const productOptions = useMemo(() => products.map((p) => ({ value: p.id, label: p.code ? `[${p.code}] ${p.name}` : p.name })), [products]);
  const change = (key, value) => { setHeader((h) => ({ ...h, [key]: value })); setDirty(true); };
  const changeLine = (index, key, value) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, [key]: value } : l)));
    setDirty(true);
  };
  const pickProduct = (index, id) => {
    const product = products.find((p) => p.id === Number(id));
    setLines((prev) => prev.map((l, i) => (i !== index ? l : {
      ...l,
      product_id: id || '',
      name: l.name || product?.name || '',
      cost_type: product?.landed_cost_type || l.cost_type,
      split_method: product?.landed_cost_split_method || l.split_method,
      tax_ids: product ? product.purchase_tax_ids || [] : l.tax_ids,
    })));
    setDirty(true);
  };

  const payload = () => ({
    date: header.date || null,
    accounting_date: header.accounting_date || null,
    vendor_reference: header.vendor_reference?.trim() || null,
    description: header.description?.trim() || null,
    vendor_id: header.vendor_id || null,
    currency_id: header.currency_id || null,
    vendor_bill_id: header.vendor_bill_id || null,
    journal_id: header.journal_id || null,
    picking_ids: header.picking_ids,
    line_ids: lines.filter((l) => l.product_id || l.name?.trim() || l.unit_price !== '').map(linePayload),
  });
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = isNew ? await landedCostService.create(payload()) : await landedCostService.update(record.id, payload());
      setDirty(false);
      if (!isNew && state === 'computed' && saved.state === 'draft') {
        notify.info('The receipts or costs changed: compute the landed cost again.');
      }
      onSaved(saved, isNew);
      return saved;
    } catch (err) {
      setError(errorMessage(err, 'The landed cost could not be saved.'));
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
      const result = await action(current);
      onSaved(result, false);
      if (message) notify.success(message);
      return result;
    } catch (err) {
      if (err?.message || err?.fieldErrors) setError(errorMessage(err));
      return null;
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
      setError(errorMessage(err, 'The landed cost could not be deleted.'));
    }
  };
  const reverse = async () => {
    setReverseOpen(false);
    setBusy('reverse');
    setError(null);
    try {
      const reversal = await landedCostService.reverse(record.id, reason.trim());
      notify.success(`${reversal.name} created: check it, compute and validate it to post the reversal.`);
      onSaved(reversal, true);
    } catch (err) {
      setError(errorMessage(err, 'The landed cost could not be reversed.'));
    } finally {
      setBusy(null);
      setReason('');
    }
  };

  const spinner = (name, icon) => (busy === name ? <CircularProgress size={12} /> : icon);
  const disabled = Boolean(busy) || saving;
  const blocker = validationBlocker(header, lines);
  const buttons = (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
      {(isNew ? rights.validate && settings.enabled : actions.compute) && (
        <Button size="small" variant={state === 'draft' ? 'contained' : 'outlined'} sx={actionSx} disabled={disabled}
          startIcon={spinner('compute', <CalculateOutlined sx={{ fontSize: 18 }} />)}
          onClick={() => run('compute', (c) => landedCostService.compute(c.id), 'Landed cost computed.').then((r) => r && setTab(1))}>
          Compute
        </Button>
      )}
      {actions.validate && (
        <Button size="small" variant="contained" color="success" sx={actionSx} disabled={disabled || dirty || Boolean(blocker)}
          title={dirty ? 'Save (and compute) the changes first' : blocker}
          startIcon={spinner('validate', <CheckCircleOutline sx={{ fontSize: 18 }} />)}
          onClick={() => window.confirm(
            `Validate ${record.name}? ${fmtQty(record.computed_total || record.amount_total)} is added to the value of the received goods `
            + '(the share already sold goes to cost of goods sold) and the journal entry is posted. A validated landed cost cannot be '
            + 'edited: it can only be reversed.',
          ) && run('validate', (c) => landedCostService.validate(c.id), 'Landed cost validated: valuation and journal entry posted.')}>
          Validate
        </Button>
      )}
      {actions.resetToDraft && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} disabled={disabled}
          startIcon={spinner('reset', <ReplayOutlined sx={{ fontSize: 18 }} />)}
          onClick={() => run('reset', (c) => landedCostService.resetToDraft(c.id), 'Back to draft.')}>
          Reset to Draft
        </Button>
      )}
      {actions.cancel && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} disabled={disabled}
          startIcon={spinner('cancel', <CancelOutlined sx={{ fontSize: 18 }} />)}
          onClick={() => window.confirm(`Cancel ${record.name}?`) && run('cancel', (c) => landedCostService.cancel(c.id), 'Landed cost cancelled.')}>
          Cancel
        </Button>
      )}
      {actions.reverse && (
        <Button size="small" variant="outlined" color="warning" sx={actionSx} disabled={disabled}
          startIcon={spinner('reverse', <UndoOutlined sx={{ fontSize: 18 }} />)} onClick={() => setReverseOpen(true)}>
          Reverse
        </Button>
      )}
      {actions.remove && (
        <Button size="small" color="error" sx={actionSx} onClick={remove} disabled={disabled}
          startIcon={<DeleteOutline sx={{ fontSize: 18 }} />}>
          Delete
        </Button>
      )}
      {state === 'cancel' ? <Chip size="small" color="error" label="Cancelled" sx={{ fontSize: 'var(--font-sm)' }} />
        : <StateBar steps={STATE_STEPS} labels={STATES} state={state} />}
    </Box>
  );

  const moves = record?.account_move_ids || [];
  const receipts = record?.picking_ids || [];
  const stats = !isNew && (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
      <SmartButton icon={<LocalShippingOutlined />} count={receipts.length} label={['Receipt', 'Receipts']}
        onClick={(e) => (receipts.length === 1 ? openTransfer(receipts[0]) : setReceiptMenu(e.currentTarget))} />
      {record.vendor_bill_id && (
        <SmartButton icon={<ReceiptLongOutlined />} count={1} label={['Vendor Bill', 'Vendor Bills']}
          onClick={() => openInvoices('purchase', null, record.vendor_bill_id)} />
      )}
      {moves.length > 0 && (
        <SmartButton icon={<AccountBalanceOutlined />} count={moves.length} label={['Journal Entry', 'Journal Entries']}
          onClick={() => (moves.length === 1 ? openJournalEntry(moves[0]) : setTab(2))} />
      )}
      {(record.reversal_of_id || record.reversed_by_id) && (
        <SmartButton icon={<SwapHorizOutlined />} count={1} label={[record.reversal_of_id ? 'Reverses' : 'Reversed By', '']}
          onClick={() => onOpen(record.reversal_of_id || record.reversed_by_id)} />
      )}
      <Menu anchorEl={receiptMenu} open={Boolean(receiptMenu)} onClose={() => setReceiptMenu(null)}>
        {receipts.map((id) => (
          <MenuItem key={id} sx={{ fontSize: 'var(--font-base)' }} onClick={() => { setReceiptMenu(null); openTransfer(id); }}>
            {lookups.name.picking(id)}
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );

  const estimate = sumQty(lines.map((l) => lineSubtotal(l.quantity || '1', l.unit_price || '0', l.discount || '0') || '0'));
  const savedById = new Map((record?.line_ids || []).map((l) => [l.id, l]));
  const ribbon = record?.reversed_by_id ? <CornerRibbon wide label="REVERSED" color="#D97706" title="A reversal landed cost corrects this one" />
    : record?.reversal_of_id ? <CornerRibbon wide label="REVERSAL" color="#7C3AED" title="Reverses another landed cost" /> : null;

  return (
    <FormView
      parentLabel="Landed Costs"
      breadcrumbs={breadcrumbs}
      onBack={onBack}
      recordName={isNew ? 'New Landed Cost' : record.name}
      onNew={settings.enabled && rights.write ? onNew : undefined}
      records={records}
      currentIndex={isNew ? -1 : records.findIndex((r) => r.id === record.id)}
      onNavigateRecord={onNavigateRecord}
      isDirty={dirty}
      saving={saving}
      disabled={!canWrite}
      onSave={() => save().catch(() => {})}
      onDiscard={() => { setHeader(headerOf(record)); setLines((record?.line_ids || []).map(editableLine)); setDirty(false); }}
      error={error}
      statSlot={stats}
      extraRightSlot={buttons}
      record={isNew ? null : record}
      model="stock_landed_cost"
      chatter={isNew ? null : { model: 'stock_landed_cost', recordId: record.id, refreshKey: `${record.state}-${chatterKey}` }}
    >
      {ribbon}
      {isNew && !settings.enabled && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 'var(--font-base)' }}>
          Landed costs are disabled (Accounting › Configuration › Settings › Landed Costs): new landed costs cannot be created.
        </Alert>
      )}
      {!isNew && !settings.enabled && (state === 'draft' || state === 'computed') && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 'var(--font-base)' }}>
          Landed costs are disabled for this company: this landed cost can be cancelled or deleted, not computed or validated.
        </Alert>
      )}
      {state === 'computed' && settings.enabled && blocker && !dirty && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 'var(--font-sm)' }}>{blocker}</Alert>
      )}
      {state === 'computed' && (
        <Alert severity="info" sx={{ mb: 2, fontSize: 'var(--font-sm)' }}>
          Computed: {fmtQty(record.computed_total)} split over the receipts (Valuation Adjustments). Changing receipts, costs or currency
          sends it back to draft.
        </Alert>
      )}
      <Grid container spacing={2.5} sx={{ pr: ribbon ? 10 : 0 }}>
        <Grid item xs={12} md={3}>
          <TextField label="Date" type="date" size="small" fullWidth value={header.date} disabled={!canWrite}
            onChange={(e) => change('date', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} md={3}>
          <TextField label="Accounting Date (empty: the date)" type="date" size="small" fullWidth value={header.accounting_date}
            disabled={!canWrite} onChange={(e) => change('accounting_date', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} md={3}>
          <Many2oneField label="Vendor" model="partner" value={header.vendor_id} disabled={!canWrite}
            onChange={(id) => change('vendor_id', id || '')} />
        </Grid>
        <Grid item xs={12} md={3}>
          <Many2oneField label="Currency (empty: the company's)" model="currency" value={header.currency_id}
            disabled={!canWrite} onChange={(id) => change('currency_id', id || '')} />
        </Grid>
        <Grid item xs={12} md={3}>
          <Many2oneField label="Vendor Bill" model="account_move" value={header.vendor_bill_id} disabled={!canWrite}
            domain={[['move_type', '=', 'in_invoice'], ['state', 'in', ['draft', 'posted']], ['company_id', '=', activeCompanyId]]}
            onChange={(id) => change('vendor_bill_id', id || '')} />
        </Grid>
        <Grid item xs={12} md={3}>
          <Many2oneField label="Journal *" model="account_journal" value={header.journal_id}
            disabled={!canWrite} placeholder="Stock or miscellaneous journal of the company"
            helperText={canWrite && !header.journal_id ? 'Required to validate: the journal of the landed cost entry.' : undefined}
            domain={[['company_id', '=', activeCompanyId], ['journal_type', 'in', ['stock', 'general']], ['active', '=', true]]}
            onChange={(id) => change('journal_id', id || '')} />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField label="Vendor Reference" size="small" fullWidth value={header.vendor_reference} disabled={!canWrite}
            onChange={(e) => change('vendor_reference', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
            <Box sx={{ flex: 1 }}>
              <Many2manyField label="Receipts (validated)" model="stock_picking" domain={receiptDomain} disabled={!canWrite}
                value={header.picking_ids} onChange={(ids) => change('picking_ids', ids.map(Number))} />
            </Box>
            {canWrite && (
              <Button size="small" variant="outlined" sx={{ ...actionSx, mt: 0.5 }} onClick={() => setPicker(true)}>Select…</Button>
            )}
          </Box>
        </Grid>
      </Grid>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mt: 2, minHeight: 44, '& .MuiTab-root': { minHeight: 44, fontSize: 'var(--font-base)', textTransform: 'none' } }}>
        <Tab label="Additional Costs" />
        <Tab label="Valuation Adjustments" disabled={isNew} />
        <Tab label="Accounting Entries" disabled={isNew} />
        <Tab label="Other Info" />
      </Tabs>

      {tab === 0 && (
        <Box sx={{ mt: 1.5 }}>
          <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5 }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
                <TableRow>
                  <TableCell sx={{ ...headCellSx, minWidth: 170 }}>Product</TableCell>
                  <TableCell sx={{ ...headCellSx, minWidth: 150 }}>Description</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 120 }}>Type</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 140 }}>Split Method</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 70 }} align="right">Qty</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 100 }} align="right">Unit Price</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 60 }} align="right">Disc. %</TableCell>
                  <TableCell sx={{ ...headCellSx, minWidth: 140 }}>Taxes</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 95 }} align="right">Subtotal</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 85 }} align="right">Tax</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 95 }} align="right">Total</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 110 }} align="right">Capitalized</TableCell>
                  <TableCell sx={{ width: 36 }} />
                </TableRow>
              </TableHead>
              <TableBody>
                {lines.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={13} align="center" sx={{ ...cellSx, py: 3, color: 'var(--text-muted)' }}>
                      Add the additional costs (landed cost products) to split over the receipts.
                    </TableCell>
                  </TableRow>
                )}
                {lines.map((line, index) => {
                  const saved = line.id ? savedById.get(line.id) : null;
                  const fromBill = Boolean(line.vendor_bill_line_id);
                  return (
                    <TableRow key={line.id || `new-${index}`} hover>
                      <TableCell sx={cellSx}>
                        {canWrite ? (
                          <Many2oneField inline options={productOptions} value={line.product_id}
                            onChange={(id) => pickProduct(index, id)} placeholder="Landed cost product" />
                        ) : (productOptions.find((o) => o.value === line.product_id)?.label || lookups.name.product(line.product_id))}
                        {fromBill && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>From vendor bill</Typography>}
                      </TableCell>
                      <TableCell sx={cellSx}>
                        {canWrite ? <TextField variant="standard" fullWidth value={line.name || ''}
                          onChange={(e) => changeLine(index, 'name', e.target.value)} {...lineInput} /> : line.name}
                      </TableCell>
                      <TableCell sx={cellSx}>
                        {canWrite ? (
                          <TextField select variant="standard" fullWidth value={line.cost_type || 'other'}
                            onChange={(e) => changeLine(index, 'cost_type', e.target.value)} {...lineInput}>
                            {COST_TYPES.map(([k, v]) => <MenuItem key={k} value={k} sx={{ fontSize: 'var(--font-base)' }}>{v}</MenuItem>)}
                          </TextField>
                        ) : labelOf(COST_TYPES, line.cost_type)}
                      </TableCell>
                      <TableCell sx={cellSx}>
                        {canWrite ? (
                          <TextField select variant="standard" fullWidth value={line.split_method || ''}
                            error={!line.split_method && Boolean(line.name || line.unit_price)}
                            SelectProps={{ displayEmpty: true }}
                            onChange={(e) => changeLine(index, 'split_method', e.target.value)} {...lineInput}>
                            <MenuItem value="" disabled sx={{ fontSize: 'var(--font-base)' }}>Choose…</MenuItem>
                            {SPLITS.map(([k, v]) => <MenuItem key={k} value={k} sx={{ fontSize: 'var(--font-base)' }}>{v}</MenuItem>)}
                          </TextField>
                        ) : labelOf(SPLITS, line.split_method)}
                      </TableCell>
                      {['quantity', 'unit_price', 'discount'].map((key) => (
                        <TableCell key={key} sx={cellSx} align="right">
                          {canWrite ? (
                            <TextField variant="standard" value={line[key] ?? ''} onChange={(e) => changeLine(index, key, e.target.value)}
                              inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} {...lineInput} />
                          ) : fmtQty(line[key])}
                        </TableCell>
                      ))}
                      <TableCell sx={cellSx}>
                        <Many2manyField inline model="account_tax" value={line.tax_ids || []} disabled={!canWrite}
                          domain={[['type_tax_use', '=', 'purchase'], ['company_id', '=', activeCompanyId]]}
                          onChange={(ids) => changeLine(index, 'tax_ids', ids.map(Number))} />
                      </TableCell>
                      <TableCell sx={cellSx} align="right">
                        {saved && !dirty ? fmtQty(saved.subtotal) : fmtQty(lineSubtotal(line.quantity || '1', line.unit_price || '0', line.discount || '0'))}
                      </TableCell>
                      <TableCell sx={cellSx} align="right" title={saved && /[1-9]/.test(String(saved.nonrecoverable_tax))
                        ? `Non-recoverable (capitalized): ${fmtQty(saved.nonrecoverable_tax)}` : 'Recoverable taxes are not capitalized'}>
                        {saved && !dirty ? fmtQty(saved.tax_amount) : '…'}
                      </TableCell>
                      <TableCell sx={cellSx} align="right">{saved && !dirty ? fmtQty(saved.total_amount) : '…'}</TableCell>
                      <TableCell sx={cellSx} align="right"><strong>{saved && !dirty ? fmtQty(saved.price_unit) : '…'}</strong></TableCell>
                      <TableCell sx={cellSx}>
                        {canWrite && (
                          <IconButton size="small" onClick={() => { setLines((prev) => prev.filter((_, i) => i !== index)); setDirty(true); }}>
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
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
            {canWrite ? (
              <Button size="small" sx={actionSx} startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
                onClick={() => { setLines((prev) => [...prev, emptyLine()]); setDirty(true); }}>
                Add a line
              </Button>
            ) : <span />}
            <Box sx={{ textAlign: 'right' }}>
              {dirty && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>Untaxed (as typed): {fmtQty(estimate)}</Typography>}
              <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
                Total to capitalize (company currency): <strong>{dirty ? '— save to compute' : fmtQty(record?.amount_total || '0')}</strong>
              </Typography>
            </Box>
          </Box>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', mt: 1 }}>
            Recoverable taxes (taxes with a tax account) are not capitalized; non-recoverable taxes are added to the landed cost.
          </Typography>
        </Box>
      )}
      {tab === 1 && <Box sx={{ mt: 1.5 }}><AdjustmentsTab record={record} lookups={lookups} /></Box>}
      {tab === 2 && <Box sx={{ mt: 1.5 }}><EntriesTab record={record} /></Box>}
      {tab === 3 && (
        <Grid container spacing={2.5} sx={{ mt: 0.5 }}>
          <Grid item xs={12}>
            <TextField label="Description" size="small" fullWidth multiline minRows={2} value={header.description} disabled={!canWrite}
              onChange={(e) => change('description', e.target.value)} {...fieldSx} />
          </Grid>
          {!isNew && (
            <Grid item xs={12}>
              <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-body)' }}>
                {[record.computed_at && `Computed ${String(record.computed_at).slice(0, 16).replace('T', ' ')}`,
                  record.validated_at && `Validated ${String(record.validated_at).slice(0, 16).replace('T', ' ')}`]
                  .filter(Boolean).join(' · ') || 'Not computed yet.'}
              </Typography>
            </Grid>
          )}
        </Grid>
      )}

      <ReceiptPicker open={picker} selected={header.picking_ids} landedCostId={record?.id} partnerId={header.vendor_id || null}
        onClose={() => setPicker(false)}
        onPick={(ids) => { setPicker(false); change('picking_ids', ids.map(Number)); }} />
      <Dialog open={reverseOpen} onClose={() => setReverseOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontSize: 'var(--font-lg)' }}>Reverse {record?.name}</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)', mb: 2 }}>
            A new draft landed cost with the opposite amounts is created on the same receipts. Compute and validate it to post
            the reversal (stock value, cost of goods sold and the journal entry). The validated history is kept.
          </Typography>
          <TextField label="Reason" size="small" fullWidth value={reason} onChange={(e) => setReason(e.target.value)} {...fieldSx} />
        </DialogContent>
        <DialogActions>
          <Button size="small" onClick={() => setReverseOpen(false)}>Discard</Button>
          <Button size="small" variant="contained" color="warning" onClick={reverse}>Reverse</Button>
        </DialogActions>
      </Dialog>
    </FormView>
  );
}

export default function LandedCosts() {
  const notify = useNotify();
  const { can } = useAuth();
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const settings = useLandedSettings(activeCompanyId);
  const [data, setData] = useState([]);
  const [receiptNames, setReceiptNames] = useState(() => new Map()); // picking id -> name, for the page shown
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const [filter, setFilter] = useState(() => landedCostFilter.get()); // { ids, label }: a receipt's or a bill's
  useEffect(() => () => landedCostFilter.clear(), []);
  // Receipts that can carry landed costs: done transfers of the incoming operation types.
  const incomingTypes = useSearchIds('stock_picking_type', [['code', '=', 'incoming']]);
  const receiptDomain = useMemo(() => [['picking_type_id', 'in', incomingTypes.ids], ['state', '=', 'done']], [incomingTypes.ids]);

  const mapRecord = useCallback((c) => ({
    ...c,
    company_label: c.company_id__display || '',
    vendor_label: c.vendor_id__display || '',
    currency_label: c.currency_id__display || '',
    bill_label: c.vendor_bill_id__display || '',
    created_by_label: c.create_uid__display || '',
    receipts_label: (c.picking_ids || []).map((id) => receiptNames.get(id) || `#${id}`).join(', '),
    amount_label: fmtQty(c.amount_total),
    state_label: STATES[c.state] || c.state,
  }), [receiptNames]);
  const filterIds = filter?.ids || null;
  const server = useMemo(() => ({
    model: 'stock_landed_cost',
    domain: filterIds ? [['id', 'in', filterIds.length ? filterIds.map(Number) : [0]]] : [],
    mapRecord,
    sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [mapRecord, reloadKey, activeCompanyId, filterIds]);

  // Names of the receipts of the page (picking_ids come as ids).
  const pageIds = [...new Set(data.flatMap((c) => c.picking_ids || []))].filter((id) => !receiptNames.has(id)).join(',');
  useEffect(() => {
    if (!pageIds) return;
    searchService.names('stock_picking', pageIds.split(',').map(Number))
      .then((names) => setReceiptNames((prev) => new Map([...prev, ...names])))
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
      notify.error(errorMessage(err, 'The landed cost could not be opened.'));
    }
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    refresh();
  };
  useRecordRoute({
    viewMode, selectedRecord: selected, data, onOpen: open, onClose: close,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });
  const canCreate = settings.enabled && can('stock_landed_cost', 'create');

  if (viewMode === 'form') {
    return (
      <LandedCostForm
        record={selected}
        settings={settings}
        receiptDomain={receiptDomain}
        lookups={lookups}
        records={data}
        onNavigateRecord={open}
        onNew={() => open(null)}
        onBack={close}
        onDeleted={close}
        onOpen={(id) => open({ id })}
        onSaved={(saved, created) => {
          setSelected(saved);
          if (created) notify.success(`${saved.name} saved.`);
          refresh();
        }}
      />
    );
  }

  return (
    <Box>
      {settings.ready && !settings.enabled && (
        <Alert severity="info" sx={{ mb: 1, fontSize: 'var(--font-base)' }}>
          Landed costs are disabled for this company: existing landed costs stay available, new ones cannot be created.
        </Alert>
      )}
      {filter && (
        <Box sx={{ mb: 1 }}>
          <Chip size="small" color="primary" variant="outlined" label={filter.label || 'Filtered'} sx={{ fontSize: 'var(--font-sm)' }}
            onDelete={() => { landedCostFilter.clear(); setFilter(null); }} />
        </Box>
      )}
      <DynamicListView
        config={listConfig}
        data={data}
        server={server}
        onRowsChange={setData}
        onRowClick={open}
        onCreateClick={canCreate ? () => open(null) : undefined}
        onRefresh={refresh}
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Landed Costs' }]}
      />
    </Box>
  );
}
