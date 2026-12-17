import { useState, useEffect, useMemo } from 'react';
import {
  Box, Button, Chip, Divider, Grid, IconButton, Tab, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import {
  Add as AddIcon, DeleteOutline as DeleteIcon, CheckCircleOutline, CancelOutlined, RestartAlt, LocalShippingOutlined,
} from '@mui/icons-material';
import FormView from '../common/FormView';
import Many2oneField from '../common/Many2oneField';
import useUnsavedWarning from '../../navigation/useUnsavedWarning';
import { openTransfers } from '../../navigation/recordLinks';
import { useAuth } from '../../context/AuthContext';
import { todayInUserZone } from '../../utils/dateTime';
import { useCompany } from '../../context/CompanyContext';
import { currencyService } from '../../services/resources/currencyService';
import { productService } from '../../services/resources/productService';
import { searchService } from '../../services/searchService';

/**
 * PurchaseOrderFormView: a request for quotation / purchase order (backend: models/purchase.py).
 *
 * Header (vendor, vendor reference, currency, company, order date, expected arrival), order lines
 * (product, description, quantity, unit price, discount %), notes, the workflow
 * Request for Quotation -> Purchase Order -> Cancelled, and the chatter (emails to the vendor, notes).
 *
 * Lines are saved with the order. The subtotals shown while editing are a preview: the server computes
 * the stored subtotals and the total (quantity x unit price x (1 - discount)).
 *
 * Dropdowns (vendor, currency, company, line products) search the server as you type (Many2oneField `model`);
 * picking a product loads that product (GET /product/view/{id}) for its description and unit.
 *
 * Receipts: confirming the order creates its receipt (Inventory > Transfers). The Receipts smart button opens
 * it (or the list of the order's receipts, backorders and returns); the Received column and the receipt status
 * follow the validated receipts.
 */
export const RECEIPT_STATUS_LABELS = {
  no: 'Nothing to receive', pending: 'Not received', partial: 'Partially received', full: 'Fully received',
};
const RECEIPT_STATUS_COLORS = { pending: '#B45309', partial: '#1D4ED8', full: '#15803D' };
export const STATE_LABELS = { draft: 'Request for Quotation', purchase: 'Purchase Order', cancel: 'Cancelled' };
const STEPS = ['draft', 'purchase'];

const headerFrom = (data, activeCompanyId) => ({
  partner_id: data?.partner_id || '',
  reference: data?.reference || '',
  currency_id: data?.currency_id || '',
  company_id: data?.company_id || (!data?.id && activeCompanyId ? activeCompanyId : ''),
  warehouse_id: data?.warehouse_id || '',
  quotation_date: data?.quotation_date || (data?.id ? '' : todayInUserZone()),
  expected_arrival: data?.expected_arrival || '',
  notes: data?.notes || '',
});

const linesFrom = (data) => (Array.isArray(data?.order_lines) ? data.order_lines : [])
  .filter((line) => !line.display_type || line.display_type === 'product')
  .map((line) => ({
    key: `line-${line.id}`,
    id: line.id,
    product_id: line.product_id || '',
    product_uom_id: line.product_uom_id || null,
    description: line.description || '',
    quantity: line.quantity ?? 1,
    price_unit: line.price_unit ?? 0,
    discount: line.discount ?? 0,
    qty_received: line.qty_received ?? 0,
  }));

const preview = (line) => {
  const amount = (Number(line.quantity) || 0) * (Number(line.price_unit) || 0) * (1 - (Number(line.discount) || 0) / 100);
  return Math.round(amount * 100) / 100;
};

// the line's product suggestions: purchasable products (an unset flag counts as purchasable, as before)
const PURCHASABLE = [['is_purchasable', 'in', [true, null]]];
const cellInput = { disableUnderline: true, sx: { fontSize: '0.8rem' } };
const numberInput = { disableUnderline: true, sx: { fontSize: '0.8rem', input: { textAlign: 'right' } } };

function StateBar({ state }) {
  const steps = state === 'cancel' ? [...STEPS, 'cancel'] : STEPS;
  return (
    <Box sx={{ display: 'flex', gap: 0.5 }}>
      {steps.map((step) => (
        <Chip key={step} size="small" label={STATE_LABELS[step]}
          sx={{ height: 22, fontSize: '0.625rem', fontWeight: 700,
            bgcolor: step === state ? '#262755' : '#F1F5F9', color: step === state ? '#FFFFFF' : '#64748B' }} />
      ))}
    </Box>
  );
}

export default function PurchaseOrderFormView({ initialData = null, records = [], onNavigateRecord, onNew, onSave, onStateChange, onBack }) {
  const isEditMode = Boolean(initialData?.id);
  const { activeCompanyId, companies } = useCompany();
  const { can } = useAuth();
  const [tab, setTab] = useState(0);
  const [symbol, setSymbol] = useState('');
  const [header, setHeader] = useState(() => headerFrom(initialData, activeCompanyId));
  const [lines, setLines] = useState(() => linesFrom(initialData));
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);
  useUnsavedWarning(isDirty);

  const state = initialData?.state || 'draft';
  const locked = state === 'cancel'; // a cancelled order is read-only until it is set back to draft

  useEffect(() => {
    setHeader(headerFrom(initialData, activeCompanyId));
    setLines(linesFrom(initialData));
    setIsDirty(false);
    setFormError(null);
  }, [initialData, activeCompanyId]);

  // Names of the lines' products, asked for once for the whole order (before the line fields mount, so
  // their own name requests join this one instead of one request per line).
  useMemo(() => {
    const ids = (initialData?.order_lines || []).map((line) => line.product_id).filter(Boolean);
    if (ids.length) searchService.names('product', ids).catch(() => {});
  }, [initialData]);

  // The currency symbol of the amounts: the selected currency only.
  useEffect(() => {
    if (!header.currency_id) { setSymbol(''); return undefined; }
    let cancelled = false;
    currencyService.getById(header.currency_id)
      .then((currency) => { if (!cancelled) setSymbol(currency?.symbol || ''); })
      .catch(() => { if (!cancelled) setSymbol(''); });
    return () => { cancelled = true; };
  }, [header.currency_id]);

  const money = (value) => `${symbol ? `${symbol} ` : ''}${Number(value || 0).toFixed(2)}`;
  const total = lines.reduce((sum, line) => sum + preview(line), 0);

  const companyCurrency = (companyId) => companies.find((c) => Number(c.id) === Number(companyId))?.currency_id || '';

  const changeHeader = (field, value) => {
    setHeader((prev) => {
      const next = { ...prev, [field]: value };
      // The currency follows the company: a new company brings its own currency.
      if (field === 'company_id' && Number(value) !== Number(prev.company_id)) {
        next.currency_id = companyCurrency(value) || prev.currency_id;
        next.warehouse_id = ''; // a warehouse of the new company is proposed
      }
      return next;
    });
    setIsDirty(true);
  };

  // The warehouse is required: an order without one (new, or its company changed) proposes the company's first.
  useEffect(() => {
    if (header.warehouse_id || !header.company_id) return undefined;
    let cancelled = false;
    searchService.nameSearch('warehouse', '', 1, [['company_id', '=', Number(header.company_id)]])
      .then((rows) => {
        const first = rows?.[0]?.id;
        if (!cancelled && first) setHeader((prev) => (prev.warehouse_id ? prev : { ...prev, warehouse_id: first }));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [header.company_id, header.warehouse_id]);

  // A new order without a currency takes its company's currency once the companies are loaded.
  useEffect(() => {
    if (isEditMode || !companies.length) return;
    setHeader((prev) => {
      if (prev.currency_id || !prev.company_id) return prev;
      const currencyId = companyCurrency(prev.company_id);
      return currencyId ? { ...prev, currency_id: currencyId } : prev;
    });
  }, [companies, isEditMode, initialData, activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeLine = (index, field, value) => {
    setIsDirty(true);
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, [field]: value } : line)));
  };

  /** Picking a product loads that product (not the whole catalogue) for its description and unit. */
  const changeProduct = async (index, productId) => {
    const key = lines[index]?.key;
    changeLine(index, 'product_id', productId);
    if (!productId) return;
    try {
      const product = await productService.getById(productId);
      if (!product) return;
      setLines((prev) => prev.map((line) => (
        line.key === key && Number(line.product_id) === Number(productId) // not changed meanwhile
          ? { ...line, description: product.purchase_description || product.name, product_uom_id: product.uom_id || null }
          : line
      )));
    } catch {
      // the line keeps the product; its description stays as typed
    }
  };

  const addLine = () => {
    setIsDirty(true);
    setLines((prev) => [...prev, { key: `new-${Date.now()}`, product_id: '', product_uom_id: null, description: '', quantity: 1, price_unit: 0, discount: 0 }]);
  };

  const removeLine = (index) => {
    setIsDirty(true);
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const discard = () => {
    const restored = headerFrom(initialData, activeCompanyId);
    if (!restored.currency_id && restored.company_id) restored.currency_id = companyCurrency(restored.company_id);
    setHeader(restored);
    setLines(linesFrom(initialData));
    setIsDirty(false);
  };

  const save = async () => {
    setFormError(null);
    if (!header.partner_id) {
      setFormError('Please select a Vendor.');
      return;
    }
    if (!header.warehouse_id) {
      setFormError('Please select a Warehouse (none yet? create one in Master > Warehouse).');
      return;
    }
    if (lines.some((line) => !line.product_id && !line.description.trim())) {
      setFormError('Every line needs a product or a description.');
      return;
    }
    const payload = {
      partner_id: Number(header.partner_id),
      reference: header.reference.trim() || null,
      currency_id: header.currency_id ? Number(header.currency_id) : null,
      company_id: header.company_id ? Number(header.company_id) : null,
      warehouse_id: Number(header.warehouse_id), // required: where the goods are received
      quotation_date: header.quotation_date || null,
      expected_arrival: header.expected_arrival || null,
      notes: header.notes.trim() || null,
      // The full list: lines removed here are deleted on the server.
      order_lines: lines.map((line) => ({
        ...(line.id ? { id: line.id } : {}),
        product_id: line.product_id ? Number(line.product_id) : null,
        product_uom_id: line.product_uom_id,
        description: line.description.trim() || null,
        quantity: Number(line.quantity) || 0,
        price_unit: Number(line.price_unit) || 0,
        discount: Number(line.discount) || 0,
        display_type: 'product',
      })),
    };
    setSaving(true);
    try {
      await onSave?.(payload);
      setIsDirty(false);
    } catch (err) {
      setFormError(err.message || 'Failed to save the purchase order.');
    } finally {
      setSaving(false);
    }
  };

  const changeState = async (next, message) => {
    setBusy(true);
    setFormError(null);
    try {
      await onStateChange(next, message);
    } catch (err) {
      setFormError(err.message || 'The status could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  const actionSx = { height: 28, fontSize: '0.6875rem', textTransform: 'none' };
  // Workflow buttons act on the saved order: hidden while there are unsaved changes.
  const actions = isEditMode && !isDirty ? (
    <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }}>
      {state === 'draft' && (
        <Button size="small" variant="contained" disabled={busy} startIcon={<CheckCircleOutline sx={{ fontSize: 15 }} />}
          onClick={() => changeState('purchase', 'Order confirmed.')} sx={{ ...actionSx, bgcolor: '#262755' }}>
          Confirm Order
        </Button>
      )}
      {state !== 'cancel' && (
        <Button size="small" variant="outlined" disabled={busy} startIcon={<CancelOutlined sx={{ fontSize: 15 }} />}
          onClick={() => window.confirm('Cancel this order?') && changeState('cancel', 'Order cancelled.')}
          sx={{ ...actionSx, color: '#475569', borderColor: '#CBD5E1' }}>
          Cancel
        </Button>
      )}
      {state === 'cancel' && (
        <Button size="small" variant="outlined" disabled={busy} startIcon={<RestartAlt sx={{ fontSize: 15 }} />}
          onClick={() => changeState('draft', 'Order set back to Request for Quotation.')}
          sx={{ ...actionSx, color: '#262755', borderColor: '#CBD5E1' }}>
          Set to Draft
        </Button>
      )}
      <StateBar state={state} />
    </Box>
  ) : null;

  // Smart button: one receipt opens it; several open the order's transfers (receipts, backorders, returns).
  const receiptIds = initialData?.picking_ids || [];
  const openReceipts = () => {
    if (isDirty && !window.confirm('Leave the order without saving your changes?')) return;
    openTransfers({ purchase_order_id: initialData.id, label: initialData.name }, receiptIds.length === 1 ? receiptIds[0] : null, 'incoming');
  };
  const showReceived = state === 'purchase' || lines.some((line) => Number(line.qty_received) > 0);

  const currentIndex = isEditMode ? records.findIndex((r) => r.id === initialData.id) : -1;
  return (
    <FormView
      parentLabel="Purchase Orders"
      onBack={onBack}
      recordName={initialData?.name || 'New Request for Quotation'}
      onNew={onNew}
      records={records}
      currentIndex={currentIndex}
      onNavigateRecord={onNavigateRecord}
      isDirty={isDirty}
      saving={saving}
      onSave={save}
      onDiscard={discard}
      error={formError}
      extraRightSlot={actions}
      record={isEditMode ? initialData : null}
      model="purchase_order"
      chatter={isEditMode ? { model: 'purchase_order', recordId: initialData.id, refreshKey: initialData } : null}
    >
      {isEditMode && (state === 'purchase' || receiptIds.length > 0) && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
          {initialData.receipt_status && initialData.receipt_status !== 'no' && (
            <Chip size="small" label={RECEIPT_STATUS_LABELS[initialData.receipt_status] || initialData.receipt_status}
              sx={{ height: 22, fontSize: '0.65rem', fontWeight: 700, bgcolor: '#F8FAFC',
                color: RECEIPT_STATUS_COLORS[initialData.receipt_status] || '#475569', border: '1px solid #E2E8F0' }} />
          )}
          {can('stock_picking', 'read') && (
            <Button variant="outlined" onClick={openReceipts} disabled={receiptIds.length === 0}
              startIcon={<LocalShippingOutlined sx={{ fontSize: 18 }} />}
              sx={{ textTransform: 'none', borderColor: '#E2E8F0', color: '#0F172A', py: 0.25, px: 1.5, lineHeight: 1.1,
                display: 'flex', alignItems: 'center' }}>
              <Box sx={{ textAlign: 'left' }}>
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, lineHeight: 1.1 }}>{receiptIds.length}</Typography>
                <Typography sx={{ fontSize: '0.65rem', color: '#64748B', lineHeight: 1.1 }}>
                  {receiptIds.length === 1 ? 'Receipt' : 'Receipts'}
                </Typography>
              </Box>
            </Button>
          )}
        </Box>
      )}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={6}>
          <Many2oneField label="Vendor" required value={header.partner_id} disabled={locked}
            model="partner"
            onChange={(id) => changeHeader('partner_id', id)} />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField fullWidth size="small" label="Vendor Reference" value={header.reference} disabled={locked}
            onChange={(e) => changeHeader('reference', e.target.value)} placeholder="The vendor's quote or order number" />
        </Grid>
        <Grid item xs={12} sm={4}>
          <Many2oneField label="Currency" value={header.currency_id} disabled={locked}
            model="currency"
            onChange={(id) => changeHeader('currency_id', id)} />
        </Grid>
        <Grid item xs={12} sm={4}>
          <Many2oneField label="Company" value={header.company_id} disabled={locked}
            model="company"
            onChange={(id) => changeHeader('company_id', id)} />
        </Grid>
        <Grid item xs={12} sm={4}>
          <Many2oneField label="Warehouse" required value={header.warehouse_id}
            disabled={locked || state === 'purchase'} // fixed once confirmed (its receipt is there)
            model="warehouse"
            domain={header.company_id ? [['company_id', '=', Number(header.company_id)]] : undefined}
            onChange={(id) => changeHeader('warehouse_id', id)} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth size="small" type="date" label="Order Date" value={header.quotation_date} disabled={locked}
            onChange={(e) => changeHeader('quotation_date', e.target.value)} InputLabelProps={{ shrink: true }} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth size="small" type="date" label="Expected Arrival" value={header.expected_arrival} disabled={locked}
            onChange={(e) => changeHeader('expected_arrival', e.target.value)} InputLabelProps={{ shrink: true }} />
        </Grid>
      </Grid>

      <Divider sx={{ mb: 1 }} />
      <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ minHeight: 32, mb: 1.5,
        '& .MuiTab-root': { textTransform: 'none', fontWeight: 600, fontSize: '0.72rem', minHeight: 32, py: 0.5 },
        '& .Mui-selected': { color: '#262755 !important' }, '& .MuiTabs-indicator': { backgroundColor: '#262755' } }}>
        <Tab label={`Products (${lines.length})`} />
        <Tab label="Terms & Notes" />
      </Tabs>

      {tab === 0 && (
        <Box>
          <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5, mb: 1.5 }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#F8FAFC' }}>
                <TableRow>
                  {[['Product', 220], ['Description', 220], ['Quantity', 90], ...(showReceived ? [['Received', 90]] : []),
                    ['Unit Price', 110], ['Disc. %', 80], ['Subtotal', 110], ['', 40]]
                    .map(([label, width], i, all) => (
                      <TableCell key={label || i} align={i >= 2 && i <= all.length - 2 ? 'right' : 'left'}
                        sx={{ fontWeight: 600, color: '#475569', fontSize: '0.7rem', minWidth: width }}>{label}</TableCell>
                    ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {lines.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={showReceived ? 8 : 7} align="center" sx={{ py: 3, color: '#64748B', fontSize: '0.75rem' }}>
                      No products yet. Click "Add a product" below.
                    </TableCell>
                  </TableRow>
                ) : lines.map((line, index) => (
                  <TableRow key={line.key} hover>
                    <TableCell sx={{ py: 0.75 }}>
                      <Many2oneField inline placeholder="Search a product" value={line.product_id} model="product"
                        domain={PURCHASABLE} disabled={locked} onChange={(id) => changeProduct(index, id)} fontSize="0.8rem"
                        InputProps={{ disableUnderline: true }} />
                    </TableCell>
                    <TableCell sx={{ py: 0.75 }}>
                      <TextField fullWidth size="small" variant="standard" value={line.description} disabled={locked}
                        onChange={(e) => changeLine(index, 'description', e.target.value)} InputProps={cellInput} />
                    </TableCell>
                    {['quantity', ...(showReceived ? ['qty_received'] : []), 'price_unit', 'discount'].map((field) => (field === 'qty_received' ? (
                      <TableCell key={field} align="right" sx={{ py: 0.75, fontSize: '0.8rem',
                        color: Number(line.qty_received) >= Number(line.quantity) && Number(line.quantity) > 0 ? '#15803D' : '#475569' }}>
                        {Number(line.qty_received || 0)}
                      </TableCell>
                    ) : (
                      <TableCell key={field} align="right" sx={{ py: 0.75 }}>
                        <TextField type="number" size="small" variant="standard" value={line[field]} disabled={locked}
                          inputProps={{ min: 0, max: field === 'discount' ? 100 : undefined, step: 'any' }}
                          onChange={(e) => changeLine(index, field, e.target.value)} InputProps={numberInput} />
                      </TableCell>
                    )))}
                    <TableCell align="right" sx={{ py: 0.75, fontWeight: 600, fontSize: '0.8rem' }}>{money(preview(line))}</TableCell>
                    <TableCell align="center" sx={{ py: 0.75 }}>
                      {!locked && (
                        <IconButton size="small" onClick={() => removeLine(index)} sx={{ color: '#EF4444' }}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
            {!locked ? (
              <Button size="small" startIcon={<AddIcon sx={{ fontSize: '0.85rem' }} />} onClick={addLine}
                sx={{ color: '#262755', fontWeight: 600, fontSize: '0.6875rem', textTransform: 'none' }}>
                Add a product
              </Button>
            ) : <span />}
            <Box sx={{ minWidth: 220, border: '1px solid #E2E8F0', borderRadius: 1.5, p: 1.5, bgcolor: '#F8FAFC' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography sx={{ fontWeight: 700, color: '#0F172A', fontSize: '0.75rem' }}>Total (untaxed):</Typography>
                <Typography sx={{ fontWeight: 700, color: '#262755', fontSize: '0.85rem' }}>{money(total)}</Typography>
              </Box>
              {isDirty && (
                <Typography sx={{ fontSize: '0.5625rem', color: '#94A3B8', mt: 0.5 }}>Preview: saved totals are computed by the server.</Typography>
              )}
            </Box>
          </Box>
        </Box>
      )}

      {tab === 1 && (
        <TextField fullWidth multiline minRows={4} value={header.notes} disabled={locked}
          onChange={(e) => changeHeader('notes', e.target.value)}
          placeholder="Delivery address, payment terms, anything the vendor needs to know..."
          InputProps={{ sx: { fontSize: '0.75rem' } }} />
      )}
    </FormView>
  );
}
