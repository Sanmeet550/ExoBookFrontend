import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Box,
  Grid,
  TextField,
  Button,
  Typography,
  Divider,
  Tabs,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Chip,
} from '@mui/material';
import {
  Add as AddIcon,
  DeleteOutline as DeleteIcon,
  CheckCircleOutline,
  CancelOutlined,
  RestartAlt,
  LockOutlined,
  LocalShippingOutlined,
} from '@mui/icons-material';
import FormView from '../common/FormView';
import Many2oneField from '../common/Many2oneField';
import useUnsavedWarning from '../../navigation/useUnsavedWarning';
import { openTransfers } from '../../navigation/recordLinks';
import { useAuth } from '../../context/AuthContext';
import { todayInUserZone } from '../../utils/dateTime';
import { currencyService } from '../../services/resources/currencyService';
import { productService } from '../../services/resources/productService';
import { searchService } from '../../services/searchService';
import { useCompany } from '../../context/CompanyContext';

/**
 * SaleOrderFormView
 * 
 * Enhanced Full-Page FormView for Sale Orders integrated with FastAPI backend schemas:
 * - SaleOrderCreate: { partner_id, currency_id, warehouse_id, company_id, name, validity_date, client_order_ref, order_lines }
 * - SaleOrderLineCreate: { product_id, description, quantity, price_unit }
 * - Multi-Company: Automatically preselects globally active company on new orders, while strictly preserving existing order company.
 * - Currency: follows the company (a new order takes its company's currency; changing the company takes the new
 *   company's currency). It can still be changed by hand afterwards.
 * - Dropdowns (customer, currency, company, warehouse, line products) search the server as you type
 *   (Many2oneField `model`): no table is downloaded for its options. Picking a product loads that product
 *   (GET /product/view/{id}) for its price.
 * - Deliveries: confirming the order creates its delivery (Inventory > Transfers). The Delivery smart button opens
 *   it (or the list of the order's deliveries, backorders and returns), like the Receipt button of purchase orders.
 */
export const DELIVERY_STATUS_LABELS = {
  no: 'Nothing to deliver', pending: 'Not delivered', partial: 'Partially delivered', full: 'Fully delivered',
};
const DELIVERY_STATUS_COLORS = { pending: '#B45309', partial: '#1D4ED8', full: '#15803D' };
export const SALE_STATE_LABELS = {
  draft: 'Quotation', sent: 'Quotation Sent', sale: 'Sales Order', done: 'Locked', cancel: 'Cancelled',
};
const SALE_STEPS = ['draft', 'sent', 'sale'];

function SaleStateBar({ state }) {
  const steps = state === 'cancel' ? [...SALE_STEPS, 'cancel'] : state === 'done' ? [...SALE_STEPS, 'done'] : SALE_STEPS;
  return (
    <Box sx={{ display: 'flex', gap: 0.5 }}>
      {steps.map((step) => (
        <Chip key={step} size="small" label={SALE_STATE_LABELS[step]}
          sx={{ height: 22, fontSize: '0.625rem', fontWeight: 700,
            bgcolor: step === state ? '#262755' : '#F1F5F9', color: step === state ? '#FFFFFF' : '#64748B' }} />
      ))}
    </Box>
  );
}

export default function SaleOrderFormView({
  initialData = null,
  records = [],
  onNavigateRecord,
  onNew,
  onSave,
  onStateChange,
  onBack,
}) {
  const isEditMode = Boolean(initialData && initialData.id);
  const { activeCompanyId, companies } = useCompany();
  const { can } = useAuth();

  // Record Navigation Indices
  const currentIndex = isEditMode && records.length > 0
    ? records.findIndex((r) => r.id === initialData.id)
    : -1;

  // Tab State: 0: Order Lines, 1: Other Info, 2: Customer Notes
  const [currentTab, setCurrentTab] = useState(0);

  // Names of the lines' products, asked for once for the whole order (before the line fields mount, so
  // their own name requests join this one instead of one request per line).
  useMemo(() => {
    const ids = (initialData?.order_lines || []).map((line) => line.product_id).filter(Boolean);
    if (ids.length) searchService.names('product', ids).catch(() => {});
  }, [initialData]);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [isDirty, setIsDirty] = useState(false);
  useUnsavedWarning(isDirty);
  const initialHeaderRef = useRef({});
  const initialLinesRef = useRef([]);

  // Header form fields matching FastAPI SaleOrderCreate schema:
  // On create (not edit), defaults company_id to the globally active company from context
  const [orderHeader, setOrderHeader] = useState({
    id: initialData?.id || '',
    name: initialData?.name || '',
    partner_id: initialData?.partner_id || '',
    currency_id: initialData?.currency_id || '',
    warehouse_id: initialData?.warehouse_id || '',
    company_id: initialData?.company_id || (!isEditMode && activeCompanyId ? activeCompanyId : ''),
    validity_date: initialData?.validity_date || (initialData?.id ? '' : todayInUserZone()),
    client_order_ref: initialData?.client_order_ref || '',
    termsAndConditions: 'Payment due within 30 days of invoice date.',
  });

  // Order Lines matching FastAPI SaleOrderLineCreate schema
  const [orderLines, setOrderLines] = useState(() => {
    if (initialData?.order_lines && Array.isArray(initialData.order_lines)) {
      return initialData.order_lines.map((line) => ({
        id: line.id || `line-${Math.random()}`,
        product_id: line.product_id || '',
        description: line.description || '',
        quantity: line.quantity ?? 1,
        price_unit: line.price_unit ?? 0,
      }));
    }
    return [];
  });

  // Track initial snapshot for dirty check and discard
  useEffect(() => {
    const headerSnap = {
      id: initialData?.id || '',
      name: initialData?.name || '',
      partner_id: initialData?.partner_id || '',
      currency_id: initialData?.currency_id || '',
      warehouse_id: initialData?.warehouse_id || '',
      company_id: initialData?.company_id || (!isEditMode && activeCompanyId ? activeCompanyId : ''),
      validity_date: initialData?.validity_date || (initialData?.id ? '' : todayInUserZone()),
      client_order_ref: initialData?.client_order_ref || '',
      termsAndConditions: 'Payment due within 30 days of invoice date.',
    };
    const linesSnap = initialData?.order_lines && Array.isArray(initialData.order_lines)
      ? initialData.order_lines.map((line) => ({
          id: line.id || `line-${Math.random()}`,
          product_id: line.product_id || '',
          description: line.description || '',
          quantity: line.quantity ?? 1,
          price_unit: line.price_unit ?? 0,
        }))
      : [];

    setOrderHeader(headerSnap);
    setOrderLines(linesSnap);
    initialHeaderRef.current = { ...headerSnap };
    initialLinesRef.current = JSON.parse(JSON.stringify(linesSnap));
    setIsDirty(false);
  }, [initialData, isEditMode, activeCompanyId]);

  // The warehouse is required: an order without one (new, or its company changed) proposes the company's first.
  useEffect(() => {
    if (orderHeader.warehouse_id) return undefined;
    let cancelled = false;
    const domain = orderHeader.company_id ? [['company_id', '=', Number(orderHeader.company_id)]] : [];
    searchService.nameSearch('warehouse', '', 1, domain)
      .then((rows) => {
        const first = rows?.[0]?.id;
        if (cancelled || !first) return;
        setOrderHeader((prev) => (prev.warehouse_id ? prev : { ...prev, warehouse_id: first }));
        if (!isEditMode && !initialHeaderRef.current.warehouse_id) {
          initialHeaderRef.current = { ...initialHeaderRef.current, warehouse_id: first };
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isEditMode, orderHeader.company_id, orderHeader.warehouse_id]);

  // The currency symbol of the amounts: the selected currency only.
  const [symbol, setSymbol] = useState('');
  useEffect(() => {
    if (!orderHeader.currency_id) { setSymbol(''); return undefined; }
    let cancelled = false;
    currencyService.getById(orderHeader.currency_id)
      .then((currency) => { if (!cancelled) setSymbol(currency?.symbol || ''); })
      .catch(() => { if (!cancelled) setSymbol(''); });
    return () => { cancelled = true; };
  }, [orderHeader.currency_id]);

  const companyCurrency = (companyId) => companies.find((c) => Number(c.id) === Number(companyId))?.currency_id || '';

  const handleHeaderChange = (field, value) => {
    setOrderHeader((prev) => {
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

  // A new order without a currency takes its company's currency once the companies are loaded.
  useEffect(() => {
    if (isEditMode || !companies.length) return;
    setOrderHeader((prev) => {
      if (prev.currency_id || !prev.company_id) return prev;
      const currencyId = companyCurrency(prev.company_id);
      if (!currencyId) return prev;
      initialHeaderRef.current = { ...initialHeaderRef.current, currency_id: currencyId };
      return { ...prev, currency_id: currencyId };
    });
  }, [companies, isEditMode, initialData, activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLineChange = (index, field, value) => {
    setIsDirty(true);
    setOrderLines((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  /** Picking a product loads that product (not the whole catalogue) for its description and price. */
  const handleProductChange = async (index, productId) => {
    const lineId = orderLines[index]?.id;
    handleLineChange(index, 'product_id', productId);
    if (!productId) return;
    try {
      const prod = await productService.getById(productId);
      if (!prod) return;
      setOrderLines((prev) => prev.map((line) => {
        if (line.id !== lineId || Number(line.product_id) !== Number(productId)) return line; // changed meanwhile
        return {
          ...line,
          description: line.description || prod.name,
          price_unit: prod.sales_price ? prod.sales_price : line.price_unit,
        };
      }));
    } catch {
      // the line keeps the product; price and description stay as typed
    }
  };

  const handleAddLine = () => {
    setIsDirty(true);
    // A new line starts empty: pick its product.
    const newLine = { id: `line-${Date.now()}`, product_id: '', description: '', quantity: 1, price_unit: 0 };
    setOrderLines((prev) => [...prev, newLine]);
  };

  const handleDeleteLine = (index) => {
    setIsDirty(true);
    setOrderLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDiscard = () => {
    setOrderHeader({ ...initialHeaderRef.current });
    setOrderLines(JSON.parse(JSON.stringify(initialLinesRef.current)));
    setIsDirty(false);
  };

  const untaxedAmount = orderLines.reduce((acc, line) => {
    const qty = Number(line.quantity) || 0;
    const price = Number(line.price_unit) || 0;
    return acc + qty * price;
  }, 0);

  const money = (value) => `${symbol ? `${symbol} ` : ''}${Number(value || 0).toFixed(2)}`;

  const totalTaxes = (untaxedAmount * 15) / 100;
  const grandTotal = untaxedAmount + totalTaxes;

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setFormError(null);

    if (!orderHeader.partner_id) {
      setFormError('Please select a Customer / Partner.');
      return;
    }
    if (!orderHeader.currency_id) {
      setFormError('Please select a Currency.');
      return;
    }
    if (!orderHeader.company_id) {
      setFormError('Please select a Company.');
      return;
    }
    if (!orderHeader.warehouse_id) {
      setFormError('Please select a Warehouse (none yet? create one in Master > Warehouse).');
      return;
    }

    // Build FastAPI payload matching SaleOrderCreate / SaleOrderUpdate schema.
    //
    // Backend schema: SaleOrderLineCreate.id is Optional[int].
    //   - Existing lines (integer id) → backend UPDATES the child record.
    //   - New lines (no id / temp string id) → backend CREATES a new child record.
    const order_lines = orderLines.map((line) => {
      const linePay = {
        product_id: Number(line.product_id),
        description: line.description || '',
        quantity: Number(line.quantity) || 0,
        price_unit: Number(line.price_unit) || 0,
      };
      // Include id only for already-persisted lines (integer id from backend)
      if (typeof line.id === 'number') {
        linePay.id = line.id;
      }
      return linePay;
    });

    const payload = {
      partner_id: Number(orderHeader.partner_id),
      currency_id: Number(orderHeader.currency_id),
      warehouse_id: Number(orderHeader.warehouse_id), // required
      company_id: Number(orderHeader.company_id),
      validity_date: orderHeader.validity_date || undefined,
      client_order_ref: orderHeader.client_order_ref || undefined,
      order_lines,
    };

    if (orderHeader.name) {
      payload.name = orderHeader.name;
    }

    setSaving(true);
    try {
      await onSave?.(payload);
      initialHeaderRef.current = { ...orderHeader };
      initialLinesRef.current = JSON.parse(JSON.stringify(orderLines));
      setIsDirty(false);
    } catch (err) {
      setFormError(err.message || 'Failed to save sales order.');
    } finally {
      setSaving(false);
    }
  };

  const handleNew = () => {
    if (onNew) {
      onNew();
    }
  };

  const state = initialData?.state || 'draft';
  const [busy, setBusy] = useState(false);
  const changeState = async (next, message) => {
    setBusy(true);
    setFormError(null);
    try {
      await onStateChange?.(next, message);
    } catch (err) {
      setFormError(err.message || 'The status could not be changed.');
    } finally {
      setBusy(false);
    }
  };
  const actionSx = { height: 28, fontSize: '0.6875rem', textTransform: 'none' };
  // Workflow buttons act on the saved order: hidden while there are unsaved changes.
  const actions = isEditMode && !isDirty && onStateChange ? (
    <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }}>
      {(state === 'draft' || state === 'sent') && (
        <Button size="small" variant="contained" disabled={busy} startIcon={<CheckCircleOutline sx={{ fontSize: 15 }} />}
          onClick={() => changeState('sale', 'Order confirmed.')} sx={{ ...actionSx, bgcolor: '#262755' }}>
          Confirm
        </Button>
      )}
      {state === 'sale' && (
        <Button size="small" variant="outlined" disabled={busy} startIcon={<LockOutlined sx={{ fontSize: 15 }} />}
          onClick={() => changeState('done', 'Order locked.')} sx={{ ...actionSx, color: '#262755', borderColor: '#CBD5E1' }}>
          Lock
        </Button>
      )}
      {['draft', 'sent', 'sale'].includes(state) && (
        <Button size="small" variant="outlined" disabled={busy} startIcon={<CancelOutlined sx={{ fontSize: 15 }} />}
          onClick={() => window.confirm('Cancel this order?') && changeState('cancel', 'Order cancelled.')}
          sx={{ ...actionSx, color: '#475569', borderColor: '#CBD5E1' }}>
          Cancel
        </Button>
      )}
      {state === 'cancel' && (
        <Button size="small" variant="outlined" disabled={busy} startIcon={<RestartAlt sx={{ fontSize: 15 }} />}
          onClick={() => changeState('draft', 'Order set back to Quotation.')}
          sx={{ ...actionSx, color: '#262755', borderColor: '#CBD5E1' }}>
          Set to Quotation
        </Button>
      )}
      <SaleStateBar state={state} />
    </Box>
  ) : null;

  // Smart button: one delivery opens it; several open the order's transfers (deliveries, backorders, returns).
  const deliveryIds = initialData?.picking_ids || [];
  const openDeliveries = () => {
    if (isDirty && !window.confirm('Leave the order without saving your changes?')) return;
    openTransfers({ sales_order_id: initialData.id, label: initialData.name },
      deliveryIds.length === 1 ? deliveryIds[0] : null, 'outgoing');
  };

  return (
    <FormView
      parentLabel="Sale Orders"
      onBack={onBack}
      recordName={orderHeader.name || (isEditMode ? `Sale Order #${orderHeader.id}` : 'New Sale Order')}
      onNew={handleNew}
      records={records}
      currentIndex={currentIndex}
      onNavigateRecord={onNavigateRecord}
      isDirty={isDirty}
      saving={saving}
      onSave={handleSubmit}
      onDiscard={handleDiscard}
      error={formError}
      extraRightSlot={actions}
      record={isEditMode ? initialData : null}
      model="sales_order"
      chatter={{ model: 'sales_order', recordId: isEditMode ? initialData.id : null, refreshKey: initialData }}
    >
        {isEditMode && (['sale', 'done'].includes(state) || deliveryIds.length > 0) && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
            {initialData.delivery_status && initialData.delivery_status !== 'no' && (
              <Chip size="small" label={DELIVERY_STATUS_LABELS[initialData.delivery_status] || initialData.delivery_status}
                sx={{ height: 22, fontSize: '0.65rem', fontWeight: 700, bgcolor: '#F8FAFC',
                  color: DELIVERY_STATUS_COLORS[initialData.delivery_status] || '#475569', border: '1px solid #E2E8F0' }} />
            )}
            {can('stock_picking', 'read') && (
              <Button variant="outlined" onClick={openDeliveries} disabled={deliveryIds.length === 0}
                startIcon={<LocalShippingOutlined sx={{ fontSize: 18 }} />}
                sx={{ textTransform: 'none', borderColor: '#E2E8F0', color: '#0F172A', py: 0.25, px: 1.5, lineHeight: 1.1,
                  display: 'flex', alignItems: 'center' }}>
                <Box sx={{ textAlign: 'left' }}>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, lineHeight: 1.1 }}>{deliveryIds.length}</Typography>
                  <Typography sx={{ fontSize: '0.65rem', color: '#64748B', lineHeight: 1.1 }}>
                    {deliveryIds.length === 1 ? 'Delivery' : 'Deliveries'}
                  </Typography>
                </Box>
              </Button>
            )}
          </Box>
        )}
        <Grid container spacing={2.5} sx={{ mb: 3 }}>
          {/* Row 1: Customer (Partner) & Order Number / Reference */}
          <Grid item xs={12} md={6}>
            <Many2oneField
              label="Customer (Partner)"
              value={orderHeader.partner_id}
              model="partner"
              onChange={(id) => handleHeaderChange('partner_id', id)}
              required
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              size="small"
              label="Customer Reference"
              placeholder="e.g. PO-REF-2026-X"
              value={orderHeader.client_order_ref}
              onChange={(e) => handleHeaderChange('client_order_ref', e.target.value)}
            />
          </Grid>

          {/* Row 2: Currency, Company, Warehouse */}
          <Grid item xs={12} sm={4}>
            <Many2oneField
              label="Currency"
              value={orderHeader.currency_id}
              model="currency"
              onChange={(id) => handleHeaderChange('currency_id', id)}
              required
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <Many2oneField
              label="Company"
              value={orderHeader.company_id}
              model="company"
              onChange={(id) => handleHeaderChange('company_id', id)}
              required
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <Many2oneField
              label="Warehouse"
              value={orderHeader.warehouse_id}
              model="warehouse"
              domain={orderHeader.company_id ? [['company_id', '=', Number(orderHeader.company_id)]] : undefined}
              onChange={(id) => handleHeaderChange('warehouse_id', id)}
              disabled={['sale', 'done', 'cancel'].includes(state)} // fixed once confirmed
              required
            />
          </Grid>
        </Grid>

        <Divider sx={{ mb: 2 }} />

        {/* Notebook Tabs Section */}
        <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 1.5 }}>
          <Tabs
            value={currentTab}
            onChange={(_, val) => setCurrentTab(val)}
            sx={{
              minHeight: 32,
              '& .MuiTab-root': {
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.72rem',
                minHeight: 32,
                py: 0.5,
                px: 1.5,
                '&.Mui-selected': {
                  color: '#262755',
                },
              },
              '& .MuiTabs-indicator': {
                backgroundColor: '#262755',
                height: 2,
              },
            }}
          >
            <Tab label="Order Lines" />
            <Tab label="Other Info" />
            <Tab label="Customer Notes" />
          </Tabs>
        </Box>

        {/* Tab 1: Order Lines */}
        {currentTab === 0 && (
          <Box>
            <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5, mb: 2 }}>
              <Table size="small">
                <TableHead sx={{ bgcolor: '#F8FAFC' }}>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 600, color: '#475569', minWidth: 200 }}>Product</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#475569', minWidth: 200 }}>Description</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#475569', width: 100 }}>Quantity</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#475569', width: 120 }}>Unit Price</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#475569', width: 120 }}>Subtotal</TableCell>
                    <TableCell align="center" sx={{ width: 50 }}></TableCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {orderLines.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ py: 3 }}>
                        <Typography variant="body2" color="text.secondary">
                          No order lines yet. Click "Add a product" below.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : (
                    orderLines.map((line, idx) => {
                      const lineTotal = (Number(line.quantity) || 0) * (Number(line.price_unit) || 0);

                      return (
                        <TableRow key={line.id || idx} hover>
                          {/* Product Select */}
                          <TableCell sx={{ py: 1 }}>
                            <Many2oneField
                              inline
                              placeholder="Search a product"
                              value={line.product_id}
                              model="product"
                              onChange={(id) => handleProductChange(idx, id)}
                              fontSize="0.85rem"
                              InputProps={{ disableUnderline: true }}
                            />
                          </TableCell>

                          {/* Description */}
                          <TableCell sx={{ py: 1 }}>
                            <TextField
                              fullWidth
                              size="small"
                              variant="standard"
                              value={line.description}
                              onChange={(e) => handleLineChange(idx, 'description', e.target.value)}
                              InputProps={{ disableUnderline: true, sx: { fontSize: '0.85rem' } }}
                            />
                          </TableCell>

                          {/* Quantity */}
                          <TableCell align="right" sx={{ py: 1 }}>
                            <TextField
                              type="number"
                              size="small"
                              variant="standard"
                              value={line.quantity}
                              onChange={(e) => handleLineChange(idx, 'quantity', e.target.value)}
                              InputProps={{
                                disableUnderline: true,
                                sx: { fontSize: '0.85rem', input: { textAlign: 'right' } },
                              }}
                            />
                          </TableCell>

                          {/* Unit Price */}
                          <TableCell align="right" sx={{ py: 1 }}>
                            <TextField
                              type="number"
                              size="small"
                              variant="standard"
                              value={line.price_unit}
                              onChange={(e) => handleLineChange(idx, 'price_unit', e.target.value)}
                              InputProps={{
                                disableUnderline: true,
                                sx: { fontSize: '0.85rem', input: { textAlign: 'right' } },
                              }}
                            />
                          </TableCell>

                          {/* Amount */}
                          <TableCell align="right" sx={{ py: 1, fontWeight: 600 }}>
                            {money(lineTotal)}
                          </TableCell>

                          {/* Delete Action */}
                          <TableCell align="center" sx={{ py: 1 }}>
                            <IconButton size="small" onClick={() => handleDeleteLine(idx)} sx={{ color: '#EF4444' }}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Actions: Add Line */}
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: 2,
              }}
            >
              <Button
                size="small"
                variant="text"
                startIcon={<AddIcon sx={{ fontSize: '0.85rem' }} />}
                onClick={handleAddLine}
                sx={{ color: '#262755', fontWeight: 600, fontSize: '0.6875rem' }}
              >
                Add a product
              </Button>

              {/* Order Totals Summary Card */}
              <Box sx={{ minWidth: 220, border: '1px solid #E2E8F0', borderRadius: 1.5, p: 1.5, bgcolor: '#F8FAFC' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6875rem' }}>Untaxed Amount:</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.6875rem' }}>{money(untaxedAmount)}</Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6875rem' }}>Estimated Taxes (15%):</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.6875rem' }}>{money(totalTaxes)}</Typography>
                </Box>
                <Divider sx={{ my: 0.5 }} />
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography sx={{ fontWeight: 700, color: '#0F172A', fontSize: '0.75rem' }}>Total:</Typography>
                  <Typography sx={{ fontWeight: 700, color: '#262755', fontSize: '0.85rem' }}>
                    {money(grandTotal)}
                  </Typography>
                </Box>
              </Box>
            </Box>
          </Box>
        )}

        {/* Tab 2: Other Info */}
        {currentTab === 1 && (
          <Box sx={{ py: 1 }}>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <Typography sx={{ fontWeight: 700, mb: 1, color: '#0F172A', fontSize: '0.75rem' }}>
                  Dates & Invoicing
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  type="date"
                  label="Validity Date"
                  value={orderHeader.validity_date}
                  onChange={(e) => handleHeaderChange('validity_date', e.target.value)}
                  InputLabelProps={{ shrink: true, sx: { fontSize: '0.6875rem' } }}
                  InputProps={{ sx: { fontSize: '0.6875rem' } }}
                />
              </Grid>
            </Grid>
          </Box>
        )}

        {/* Tab 3: Customer Notes */}
        {currentTab === 2 && (
          <Box sx={{ py: 1 }}>
            <Typography sx={{ fontWeight: 700, mb: 1, color: '#0F172A', fontSize: '0.75rem' }}>
              Terms, Conditions & Internal Notes
            </Typography>
            <TextField
              fullWidth
              multiline
              rows={3}
              value={orderHeader.termsAndConditions}
              onChange={(e) => handleHeaderChange('termsAndConditions', e.target.value)}
              placeholder="Terms and conditions that will appear on the quotation/invoice..."
              InputProps={{ sx: { fontSize: '0.6875rem' } }}
            />
          </Box>
        )}

    </FormView>
  );
}
