import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton,
  MenuItem, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import {
  AddOutlined, CancelOutlined, DeleteOutline, LocalShippingOutlined, PublishOutlined, ReceiptLongOutlined, ShoppingCartOutlined,
  UndoOutlined,
} from '@mui/icons-material';
import { DynamicListView, FormView } from '../common';
import CornerRibbon from '../common/CornerRibbon';
import Many2oneField from '../common/Many2oneField';
import SmartButton from '../common/SmartButton';
import { invoiceFilter, openLandedCosts, openPurchaseOrder, openSaleOrder, orderCrumbs } from '../../navigation/recordLinks';
import useRecordRoute from '../../navigation/useRecordRoute';
import useUnsavedWarning from '../../navigation/useUnsavedWarning';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { currencyService } from '../../services/resources/currencyService';
import { invoiceService } from '../../services/resources/accountService';
import { landedCostService } from '../../services/resources/valuationService';
import { productService } from '../../services/resources/productService';
import { searchService } from '../../services/searchService';
import { StateBar, actionSx, cellSx, errorText, fmtQty, headCellSx, sumQty } from '../inventory/stockShared';
import { ENTRY_STATES, ENTRY_STATE_COLORS, LINE_TYPES, today, useAccountLookups } from './accountShared';
import { FiscalFields, TaxCell, TotalsBox, moneyOf, taxPayload, useDocumentTaxes } from './documentLines';

/**
 * Accounting > Invoices (customer invoices and credit notes) and Accounting > Bills (vendor bills and credit notes):
 * the same screen and the same table (account_move), by move type. ACCOUNTING.md "Invoices and bills".
 * Backend: api/invoice.py, services/account/invoices.py.
 *
 *   Draft      from an order (Create Invoice / Create Bill) or by hand; lines, taxes and dates can be changed
 *   Post       numbers it and posts its journal entry: receivable / payable, income / expense and taxes
 *   Credit Note   a draft credit note of a posted invoice; posting it reduces the amount due
 *   Cancel, Delete   drafts only
 *
 * The list loads one page at a time (POST /records/account_move/search); a document opens with its lines.
 */
const DOCUMENTS = {
  sale: {
    menu: 'Invoices', word: 'Invoice', partner: 'Customer', reference: 'Customer Reference', orderKey: 'sales_order_id', order: 'Sales Order',
    openOrder: openSaleOrder, invoice: 'out_invoice', refund: 'out_refund', products: [['is_sellable', 'in', [true, null]]],
    types: { out_invoice: 'Customer Invoice', out_refund: 'Customer Credit Note' },
  },
  purchase: {
    menu: 'Bills', word: 'Bill', partner: 'Vendor', reference: 'Bill Reference', orderKey: 'purchase_order_id', order: 'Purchase Order',
    openOrder: openPurchaseOrder, invoice: 'in_invoice', refund: 'in_refund', products: [['is_purchasable', 'in', [true, null]]],
    types: { in_invoice: 'Vendor Bill', in_refund: 'Vendor Credit Note' },
  },
};

/**
 * The flag of a document settled by credit notes, from the stored amounts (a posted credit note lowers the amount due):
 * an invoice is credited in full or in part, its credit note is settled. null: no flag (drafts, nothing credited).
 */
const creditFlag = (move) => {
  if (move?.state !== 'posted') return null;
  if (move.move_type.endsWith('_refund')) {
    return move.reversed_entry_id ? { label: 'Settled', color: 'var(--success-text)', title: 'This credit note was deducted from its invoice or bill.' } : null;
  }
  const [total, due] = [Number(move.amount_total), Number(move.amount_residual)];
  if (total <= 0 || due >= total) return null;
  return due <= 0 ? { label: 'Credited', color: 'var(--success-text)', title: 'Settled in full by credit notes: nothing is due.' }
    : { label: 'Partly Credited', color: 'var(--warning-text)', title: 'Settled in part by credit notes: the rest is still due.' };
};

const only = (key, label, group, conditions) => ({ key, label, group, domain: { match: 'all', conditions } });
const listConfig = (doc) => ({
  title: doc.menu,
  registryModel: 'account_move',
  subtitle: `${Object.values(doc.types)[0]}s and credit notes`,
  primaryKey: 'id',
  createButtonText: `New ${doc.word}`,
  defaultOrderBy: 'invoice_date',
  defaultOrder: 'desc',
  searchGroupBys: ['partner_id', 'state', 'move_type', 'invoice_date', 'invoice_date_due', 'currency_id'],
  searchFilters: [
    ...Object.entries(ENTRY_STATES).map(([state, label]) => only(state, label, 'state', [{ field: 'state', operator: '=', value: state }])),
    only('invoices', `${doc.word}s`, 'type', [{ field: 'move_type', operator: '=', value: doc.invoice }]),
    only('refunds', 'Credit Notes', 'type', [{ field: 'move_type', operator: '=', value: doc.refund }]),
    only('unpaid', 'Amount Due', 'due', [{ field: 'state', operator: '=', value: 'posted' }, { field: 'amount_residual', operator: '>', value: 0 }]),
  ],
  columns: [
    { field: 'number', headerName: 'Number', width: 135, sortable: true },
    { field: 'partner_label', headerName: doc.partner, flex: 1.2 },
    { field: 'invoice_date', headerName: `${doc.word} Date`, width: 95, sortable: true },
    { field: 'invoice_date_due', headerName: 'Due Date', width: 95, sortable: true },
    { field: 'ref', headerName: 'Reference', flex: 1 },
    { field: 'amount_untaxed', headerName: 'Untaxed', width: 100, align: 'right', type: 'currency', sortable: true },
    { field: 'amount_tax', headerName: 'Tax', width: 85, align: 'right', type: 'currency', sortable: true },
    { field: 'amount_total', headerName: 'Total', width: 100, align: 'right', type: 'currency', sortable: true },
    { field: 'amount_residual', headerName: 'Amount Due', width: 100, align: 'right', type: 'currency', sortable: true },
    { field: 'state_label', headerName: 'Status', width: 80, type: 'chip', chipColors: ENTRY_STATE_COLORS },
    {
      field: 'credit_flag', headerName: 'Credit Note', width: 100, sortable: false,
      render: (row) => {
        const flag = creditFlag(row);
        return flag && (
          <Chip size="small" label={flag.label} title={flag.title}
            sx={{ height: 22, fontSize: 'var(--font-xs)', fontWeight: 600, bgcolor: flag.color, color: 'var(--text-inverse)' }} />
        );
      },
    },
  ],
});

const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
const plain = (value) => fmtQty(value).replace(/,/g, '');
const headerOf = (record, doc, company) => ({
  move_type: record?.move_type || doc.invoice,
  company_id: record?.company_id || company?.id || '',
  partner_id: record?.partner_id || '',
  currency_id: record?.currency_id || company?.currency_id || '',
  journal_id: record?.journal_id || '',
  invoice_date: record?.invoice_date || today(),
  invoice_date_due: record?.invoice_date_due || '',
  payment_term_id: record?.payment_term_id || '',
  fiscal_position_id: record?.fiscal_position_id || '',
  ref: record?.ref || '',
  narration: record?.narration || '',
});
const linesOf = (record) => (record?.line_ids || []).map((line) => ({
  ...line, key: `line-${line.id}`, quantity: plain(line.quantity), price_unit: plain(line.price_unit) || '0', discount: plain(line.discount) || '0',
}));
let lineNumber = 0;
const emptyLine = () => {
  lineNumber += 1;
  return { key: `new-${lineNumber}`, product_id: '', name: '', account_id: null, quantity: '1', price_unit: '0', discount: '0', tax_ids: null };
};

function CreditNoteDialog({ open, invoice, onClose, onDone }) {
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!open) return;
    setDate(today());
    setReason('');
    setError(null);
  }, [open]);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await invoiceService.creditNote(invoice.id, { date: date || null, reason: reason.trim() || null }));
    } catch (err) {
      setError(errorText(err, 'The credit note could not be created.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>Credit Note for {invoice.name}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>}
        <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
          A draft credit note with the same lines is created. Lower the quantities to credit a part, then post it.
        </Typography>
        <TextField label="Date" type="date" size="small" value={date} onChange={(e) => setDate(e.target.value)} {...fieldSx} />
        <TextField label="Reason" size="small" value={reason} onChange={(e) => setReason(e.target.value)} {...fieldSx} />
      </DialogContent>
      <DialogActions>
        <Button size="small" sx={actionSx} onClick={onClose} disabled={busy}>Cancel</Button>
        <Button size="small" variant="contained" sx={actionSx} onClick={submit} disabled={busy}
          startIcon={busy ? <CircularProgress size={12} /> : null}>
          Create Draft
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** The journal entry of the document: receivable / payable, income / expense, taxes (and cost of goods sold). */
function JournalItems({ lines, lookups }) {
  return (
    <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5 }}>
      <Table size="small">
        <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
          <TableRow>
            {['Account', 'Label', 'Type'].map((label) => <TableCell key={label} sx={headCellSx}>{label}</TableCell>)}
            {['Debit', 'Credit'].map((label) => <TableCell key={label} sx={{ ...headCellSx, width: 130 }} align="right">{label}</TableCell>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.id} hover>
              <TableCell sx={cellSx}>{lookups.name.account(line.account_id)}</TableCell>
              <TableCell sx={cellSx}>{line.name}</TableCell>
              <TableCell sx={cellSx}>{LINE_TYPES[line.line_type] || line.line_type}</TableCell>
              <TableCell sx={cellSx} align="right">{fmtQty(line.debit)}</TableCell>
              <TableCell sx={cellSx} align="right">{fmtQty(line.credit)}</TableCell>
            </TableRow>
          ))}
          <TableRow sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableCell sx={{ ...cellSx, fontWeight: 600 }} colSpan={3}>Total</TableCell>
            <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{fmtQty(sumQty(lines.map((l) => l.debit)))}</TableCell>
            <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{fmtQty(sumQty(lines.map((l) => l.credit)))}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function InvoiceForm({ use, record, lookups, breadcrumbs, records, onNavigateRecord, onNew, onBack, onSaved, onDeleted, onOpen }) {
  const doc = DOCUMENTS[use];
  const notify = useNotify();
  const { can } = useAuth();
  const { activeCompanyId, companies } = useCompany();
  const company = companies.find((c) => Number(c.id) === Number(activeCompanyId));
  const isNew = !record?.id;
  const state = record?.state || 'draft';
  const editable = state === 'draft' && can('account_move', isNew ? 'create' : 'write');
  const fromOrder = Boolean(record?.[doc.orderKey]);
  const [header, setHeader] = useState(() => headerOf(record, doc, company));
  const [lines, setLines] = useState(() => (isNew ? [emptyLine()] : linesOf(record)));
  const [tab, setTab] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null); // 'save' | 'post' | 'cancel'
  const [error, setError] = useState(null);
  const [crediting, setCrediting] = useState(false);
  const [symbol, setSymbol] = useState('');
  // Landed costs of a vendor bill (LANDED_COSTS.md "Vendor bills"), as in Odoo: with landed costs enabled
  // (Accounting settings) a draft or posted bill offers "Create Landed Costs"; the Landed Costs smart button lists
  // the ones made from it. Read again when the bill changes state (post, cancel).
  const [landed, setLanded] = useState(null);
  const billId = record?.move_type === 'in_invoice' && ['draft', 'posted'].includes(record?.state) ? record.id : null;
  const billState = record?.state;
  useEffect(() => {
    setLanded(null);
    if (!billId || !can('stock_landed_cost', 'read')) return undefined;
    let alive = true;
    landedCostService.ofBill(billId).then((r) => { if (alive) setLanded(r); }).catch(() => {});
    return () => { alive = false; };
  }, [billId, billState, can]);
  useUnsavedWarning(dirty);

  const restore = () => {
    setHeader(headerOf(record, doc, company));
    setLines(isNew ? [emptyLine()] : linesOf(record));
    setDirty(false);
    setError(null);
  };
  useEffect(() => {
    restore();
    setTab(0);
    const ids = (record?.line_ids || []).map((line) => line.product_id).filter(Boolean);
    if (ids.length) searchService.names('product', ids).catch(() => {});
  }, [record]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new document waits for the companies to know its currency.
  useEffect(() => {
    if (isNew && company) setHeader((prev) => ({ ...prev, company_id: company.id, currency_id: prev.currency_id || company.currency_id || '' }));
  }, [isNew, company]);
  useEffect(() => {
    if (!header.currency_id) return undefined;
    let alive = true;
    currencyService.getById(header.currency_id).then((c) => alive && setSymbol(c?.symbol || '')).catch(() => {});
    return () => { alive = false; };
  }, [header.currency_id]);

  // A posted document shows its stored amounts; a draft what the server computes for the screen.
  const taxes = useDocumentTaxes({ use, record, header, setHeader, lines, setLines, date: header.invoice_date, enabled: editable });
  const money = moneyOf(symbol, taxes.totals?.decimal_places);
  const totals = editable ? taxes.totals : record;
  const amountsOf = (line) => (editable ? taxes.line(line.key)
    : { subtotal: line.price_subtotal, price_tax: line.price_tax, price_total: line.price_total });

  const change = (key, value) => {
    setHeader((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    if (key === 'partner_id') taxes.detectPosition();
    if (key === 'fiscal_position_id') taxes.positionChanged();
  };
  const changeLine = (key, changes) => {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...changes } : line)));
    setDirty(true);
  };
  const pickProduct = async (key, productId) => {
    changeLine(key, { product_id: productId, tax_ids: null, tax_manual: false, account_id: null });
    if (!productId) return;
    try {
      const product = await productService.getById(productId);
      setLines((prev) => prev.map((line) => (line.key !== key || Number(line.product_id) !== Number(productId) ? line : {
        ...line, product_uom_id: product.uom_id || null,
        name: (use === 'sale' ? product.sales_description : product.purchase_description) || product.name,
        price_unit: use === 'sale' && product.sales_price ? String(product.sales_price) : line.price_unit,
      })));
    } catch {
      // the line keeps the product; its description and price stay as typed
    }
  };

  const save = async () => {
    setError(null);
    if (!header.partner_id) {
      setError(`Please select the ${doc.partner.toLowerCase()}.`);
      return null;
    }
    const payload = {
      partner_id: Number(header.partner_id), currency_id: header.currency_id ? Number(header.currency_id) : null,
      invoice_date: header.invoice_date || null, invoice_date_due: header.invoice_date_due || null,
      payment_term_id: header.payment_term_id ? Number(header.payment_term_id) : null, ref: header.ref.trim() || null,
      narration: header.narration.trim() || null,
      ...(header.journal_id ? { journal_id: Number(header.journal_id) } : {}),
      // left out while it is being looked up: the server finds it
      ...(taxes.detecting ? {} : { fiscal_position_id: header.fiscal_position_id ? Number(header.fiscal_position_id) : null }),
      line_ids: lines.filter((line) => line.product_id || line.name?.trim()).map((line) => ({
        ...(line.id ? { id: line.id } : {}), product_id: line.product_id ? Number(line.product_id) : null,
        name: line.name?.trim() || null, quantity: String(line.quantity || 0), price_unit: String(line.price_unit || 0),
        discount: String(line.discount || 0), product_uom_id: line.product_uom_id || null,
        ...(line.account_id ? { account_id: line.account_id } : {}), ...taxPayload(line),
      })),
    };
    setBusy('save');
    try {
      const saved = isNew ? await invoiceService.create({ ...payload, move_type: header.move_type }) : await invoiceService.update(record.id, payload);
      setDirty(false);
      onSaved(saved, isNew);
      return saved;
    } catch (err) {
      setError(errorText(err, 'The document could not be saved.'));
      return null;
    } finally {
      setBusy(null);
    }
  };

  /** Post / cancel: the changes on screen are saved first. */
  const run = async (action, question, done) => {
    if (!window.confirm(question)) return;
    const current = dirty || isNew ? await save() : record;
    if (!current) return;
    setBusy(action);
    setError(null);
    try {
      onSaved(await invoiceService[action](current.id), false);
      notify.success(done);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    if (!window.confirm('Delete this draft?')) return;
    try {
      await invoiceService.delete(record.id);
      notify.success('Draft deleted.');
      onDeleted();
    } catch (err) {
      setError(errorText(err, 'The draft could not be deleted.'));
    }
  };

  const type = doc.types[header.move_type];
  const flag = creditFlag(record);
  const refund = header.move_type === doc.refund;
  const icon = (name, Icon) => (busy === name ? <CircularProgress size={12} /> : <Icon sx={{ fontSize: 18 }} />);
  const buttons = (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
      {editable && can('account_move', 'validate') && (
        <Button size="small" variant="contained" sx={{ ...actionSx, bgcolor: 'var(--color-primary)' }} disabled={Boolean(busy)} startIcon={icon('post', PublishOutlined)}
          onClick={() => run('post', `Post this ${type.toLowerCase()}? Once posted it cannot be changed, only credited.`, `${type} posted.`)}>
          Post
        </Button>
      )}
      {state === 'posted' && !refund && Number(record.amount_residual) > 0 && can('account_move', 'create') && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} startIcon={<UndoOutlined sx={{ fontSize: 18 }} />} onClick={() => setCrediting(true)}>
          Credit Note
        </Button>
      )}
      {!isNew && editable && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} disabled={Boolean(busy)} startIcon={icon('cancel', CancelOutlined)}
          onClick={() => run('cancel', 'Cancel this draft? A cancelled document is kept, and its quantities can be invoiced again.', `${type} cancelled.`)}>
          Cancel
        </Button>
      )}
      {landed?.can_create && can('stock_landed_cost', 'create') && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} disabled={Boolean(busy) || dirty}
          startIcon={icon('landed', LocalShippingOutlined)}
          title={dirty ? 'Save the bill first'
            : 'A landed cost linked to this bill: its vendor, currency, reference, landed cost lines and the receipts of its purchase orders'}
          onClick={async () => {
            setBusy('landed');
            setError(null);
            try {
              const created = await landedCostService.createFromBill(record.id);
              notify.success(`${created.name} created from ${record.name || 'the bill'}: choose the journal, check the receipts and costs, then compute and validate it.`);
              openLandedCosts({ ids: [created.id], label: `Bill ${record.name}` }, created.id);
            } catch (err) {
              setError(errorText(err, 'The landed cost could not be created.'));
            } finally {
              setBusy(null);
            }
          }}>
          Create Landed Costs
        </Button>
      )}
      {!isNew && state === 'draft' && can('account_move', 'delete') && (
        <Button size="small" color="error" sx={actionSx} onClick={remove} startIcon={<DeleteOutline sx={{ fontSize: 18 }} />}>Delete</Button>
      )}
      <StateBar steps={['draft', 'posted']} labels={ENTRY_STATES} state={state} />
    </Box>
  );
  const accountOptions = lookups.options.activeAccounts;
  const creditNotes = record?.credit_note_ids || [];
  const number = (line, key) => (editable ? (
    <TextField variant="standard" type="number" value={line[key]} onChange={(e) => changeLine(line.key, { [key]: e.target.value })}
      inputProps={{ min: key === 'price_unit' ? undefined : 0, max: key === 'discount' ? 100 : undefined, step: 'any', style: { textAlign: 'right' } }}
      InputProps={{ disableUnderline: true, sx: { fontSize: 'var(--font-base)' } }} />
  ) : fmtQty(line[key]));

  return (
    <FormView
      parentLabel={doc.menu}
      breadcrumbs={breadcrumbs}
      onBack={onBack}
      recordName={isNew ? `New ${type}` : (record.name || `Draft ${type}`)}
      onNew={onNew}
      records={records}
      currentIndex={isNew ? -1 : records.findIndex((r) => r.id === record.id)}
      onNavigateRecord={onNavigateRecord}
      isDirty={dirty}
      saving={busy === 'save'}
      disabled={!editable}
      onSave={save}
      onDiscard={restore}
      error={error}
      extraRightSlot={buttons}
      record={isNew ? null : record}
      model="account_move"
    >
      {flag && <CornerRibbon wide label={flag.label.toUpperCase()} color={flag.color} title={flag.title} />}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 2, pr: flag ? 14 : 0, flexWrap: 'wrap' }}>
        <Box>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>{type}</Typography>
          <Typography sx={{ fontSize: 'var(--font-2xl)', fontWeight: 700, color: 'var(--text-primary)' }}>{record?.name || 'Draft'}</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
          {record?.reversed_entry_id && (
            <Button size="small" sx={actionSx} onClick={() => onOpen(record.reversed_entry_id)}>Open the credited {doc.word.toLowerCase()}</Button>
          )}
          {fromOrder && (
            <SmartButton icon={<ShoppingCartOutlined sx={{ fontSize: 20 }} />} count={1} label={[doc.order, doc.order]}
              onClick={() => (!dirty || window.confirm('Leave without saving your changes?')) && doc.openOrder(record[doc.orderKey])} />
          )}
          {landed?.landed_cost_ids?.length > 0 && (
            <SmartButton icon={<LocalShippingOutlined sx={{ fontSize: 20 }} />} count={landed.landed_cost_ids.length}
              label={['Landed Cost', 'Landed Costs']}
              onClick={() => openLandedCosts({ ids: landed.landed_cost_ids, label: `Bill ${record.name}` },
                landed.landed_cost_ids.length === 1 ? landed.landed_cost_ids[0] : null)} />
          )}
          {creditNotes.map((id, index) => (
            <Button key={id} size="small" variant="outlined" sx={actionSx} startIcon={<ReceiptLongOutlined sx={{ fontSize: 18 }} />} onClick={() => onOpen(id)}>
              Credit Note{creditNotes.length > 1 ? ` ${index + 1}` : ''}
            </Button>
          ))}
        </Box>
      </Box>

      <Grid container spacing={2.5}>
        {isNew && (
          <Grid item xs={12} md={3}>
            <TextField select label="Document" size="small" fullWidth value={header.move_type} onChange={(e) => change('move_type', e.target.value)} {...fieldSx}>
              {Object.entries(doc.types).map(([value, label]) => <MenuItem key={value} value={value} sx={{ fontSize: 'var(--font-base)' }}>{label}</MenuItem>)}
            </TextField>
          </Grid>
        )}
        <Grid item xs={12} md={isNew ? 5 : 6}>
          <Many2oneField label={doc.partner} required model="partner" value={header.partner_id} disabled={!editable || fromOrder}
            onChange={(id) => change('partner_id', id || '')} />
        </Grid>
        <Grid item xs={12} md={isNew ? 4 : 6}>
          <TextField label={doc.reference} size="small" fullWidth value={header.ref} disabled={!editable} onChange={(e) => change('ref', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <TextField label={`${refund ? 'Credit Note' : doc.word} Date`} type="date" size="small" fullWidth value={header.invoice_date} disabled={!editable}
            onChange={(e) => change('invoice_date', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <TextField label="Due Date" type="date" size="small" fullWidth value={header.invoice_date_due}
            disabled={!editable || Boolean(header.payment_term_id)} onChange={(e) => change('invoice_date_due', e.target.value)}
            helperText={editable && header.payment_term_id ? 'From the payment terms, on saving' : undefined}
            FormHelperTextProps={{ sx: { fontSize: 'var(--font-xs)' } }} {...fieldSx} />
        </Grid>
        <FiscalFields header={header} disabled={!editable} size={{ xs: 12, sm: 6, md: 3 }} onPosition={(id) => change('fiscal_position_id', id)}
          onTerm={(id) => change('payment_term_id', id)} />
        <Grid item xs={12} sm={6} md={3}>
          <Many2oneField label="Currency" model="currency" value={header.currency_id} disabled={!editable || fromOrder}
            onChange={(id) => change('currency_id', id || '')} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Many2oneField label="Journal" model="account_journal" value={header.journal_id} disabled={!editable}
            domain={[['journal_type', '=', use], ['active', '=', true]]} placeholder="Default"
            onChange={(id) => change('journal_id', id || '')} />
        </Grid>
      </Grid>

      <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ minHeight: 44, my: 2,
        '& .MuiTab-root': { textTransform: 'none', fontWeight: 600, fontSize: 'var(--font-sm)', minHeight: 44, py: 0.5 },  }}>
        <Tab label={`${doc.word} Lines (${lines.length})`} />
        <Tab label="Journal Items" disabled={isNew} />
        <Tab label="Notes" />
      </Tabs>

      {tab === 0 && (
        <Box>
          <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5, mb: 2 }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
                <TableRow>
                  {[['Product', 180], ['Description', 180], ['Account', 170], ['Quantity', 80, 1], ['Unit Price', 95, 1], ['Disc. %', 70, 1],
                    ['Taxes', 150], ['Tax Excl.', 100, 1], ['Tax', 85, 1], ['Tax Incl.', 100, 1]].map(([label, width, right]) => (
                    <TableCell key={label} align={right ? 'right' : 'left'} sx={{ ...headCellSx, minWidth: width }}>{label}</TableCell>
                  ))}
                  {editable && <TableCell sx={{ width: 40 }} />}
                </TableRow>
              </TableHead>
              <TableBody>
                {lines.map((line) => {
                  const amounts = amountsOf(line);
                  return (
                    <TableRow key={line.key} hover>
                      <TableCell sx={cellSx}>
                        <Many2oneField inline model="product" placeholder="Product" value={line.product_id || ''} domain={doc.products}
                          disabled={!editable || Boolean(line.sale_line_id || line.purchase_line_id)}
                          onChange={(id) => pickProduct(line.key, id || '')} InputProps={{ disableUnderline: true }} />
                      </TableCell>
                      <TableCell sx={cellSx}>
                        {editable ? (
                          <TextField variant="standard" fullWidth value={line.name || ''} onChange={(e) => changeLine(line.key, { name: e.target.value })}
                            InputProps={{ disableUnderline: true, sx: { fontSize: 'var(--font-base)' } }} />
                        ) : line.name}
                      </TableCell>
                      <TableCell sx={cellSx}>
                        {editable ? (
                          <Autocomplete size="small" options={accountOptions} value={accountOptions.find((o) => o.value === line.account_id) || null}
                            isOptionEqualToValue={(a, b) => a.value === b.value}
                            onChange={(_, option) => changeLine(line.key, { account_id: option?.value || null })}
                            ListboxProps={{ style: { fontSize: 'var(--font-base)' } }}
                            renderInput={(params) => (
                              <TextField {...params} variant="standard" placeholder="Default"
                                InputProps={{ ...params.InputProps, disableUnderline: true, sx: { fontSize: 'var(--font-base)' } }} />
                            )} />
                        ) : lookups.name.account(line.account_id)}
                      </TableCell>
                      <TableCell sx={cellSx} align="right">{number(line, 'quantity')}</TableCell>
                      <TableCell sx={cellSx} align="right">{number(line, 'price_unit')}</TableCell>
                      <TableCell sx={cellSx} align="right">{number(line, 'discount')}</TableCell>
                      <TableCell sx={cellSx}>
                        <TaxCell use={use} companyId={header.company_id} line={line} disabled={!editable}
                          onChange={(ids) => changeLine(line.key, { tax_ids: ids, tax_manual: true })} />
                      </TableCell>
                      <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{money(amounts?.subtotal)}</TableCell>
                      <TableCell sx={cellSx} align="right">{money(amounts?.price_tax)}</TableCell>
                      <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{money(amounts?.price_total)}</TableCell>
                      {editable && (
                        <TableCell sx={cellSx}>
                          <IconButton size="small" onClick={() => { setLines((prev) => prev.filter((each) => each.key !== line.key)); setDirty(true); }}>
                            <DeleteOutline sx={{ fontSize: 18 }} />
                          </IconButton>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
            {editable ? (
              <Button size="small" sx={actionSx} startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
                onClick={() => { setLines((prev) => [...prev, emptyLine()]); setDirty(true); }}>
                Add a line
              </Button>
            ) : <span />}
            <TotalsBox totals={totals} money={money} error={editable ? taxes.error : null}
              due={state === 'posted' && !refund ? record.amount_residual : undefined} />
          </Box>
        </Box>
      )}
      {tab === 1 && record && (
        <>
          {dirty && <Alert severity="info" sx={{ mb: 1, fontSize: 'var(--font-sm)' }}>Save to update the journal items.</Alert>}
          <JournalItems lines={record.journal_line_ids} lookups={lookups} />
        </>
      )}
      {tab === 2 && (
        <TextField fullWidth multiline minRows={4} value={header.narration} disabled={!editable} label="Terms and Notes"
          onChange={(e) => change('narration', e.target.value)} {...fieldSx} />
      )}
      {record?.id && (
        <CreditNoteDialog open={crediting} invoice={record} onClose={() => setCrediting(false)}
          onDone={(credit) => { setCrediting(false); notify.success('Draft credit note created.'); onOpen(credit.id); }} />
      )}
    </FormView>
  );
}

export default function Invoices({ use }) {
  const doc = DOCUMENTS[use];
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const lookups = useAccountLookups();
  const [data, setData] = useState([]); // the documents on screen (record navigation in the form)
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [symbols, setSymbols] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const [filter, setFilter] = useState(() => invoiceFilter.get()); // the order this list was opened from
  // The filter belongs to this visit: leaving the screen forgets it (a page refresh keeps it).
  useEffect(() => () => invoiceFilter.clear(), []);
  useEffect(() => {
    currencyService.getAll()
      .then((rows) => setSymbols(Object.fromEntries((Array.isArray(rows) ? rows : []).map((c) => [c.id, c.symbol || c.name]))))
      .catch(() => {});
  }, []);

  const config = useMemo(() => listConfig(doc), [doc]);
  const mapRecord = useCallback((move) => ({
    ...move,
    credit_flag: creditFlag(move)?.label || '', // also in exports
    number: move.name || (move.move_type === doc.refund ? '(draft credit note)' : '(draft)'),
    partner_label: move.partner_id__display || '',
    currency_symbol: symbols[move.currency_id] || move.currency_id__display || '',
    state_label: ENTRY_STATES[move.state] || move.state,
  }), [doc, symbols]);
  const orderId = filter?.[doc.orderKey];
  const server = useMemo(() => ({
    model: 'account_move',
    domain: [['move_type', 'in', Object.keys(doc.types)], ...(orderId ? [[doc.orderKey, '=', Number(orderId)]] : [])],
    mapRecord,
    sortFields: { number: 'name', state_label: 'state' },
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [doc, orderId, mapRecord, reloadKey, activeCompanyId]);

  /** Opens a document with its lines (list rows have none); no row: a new one. */
  const open = async (row) => {
    if (row?.id) {
      try {
        setSelected(await invoiceService.getById(row.id));
      } catch (err) {
        notify.error(errorText(err, 'The document could not be opened.'));
        return;
      }
    } else {
      setSelected(null);
    }
    setViewMode('form');
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    refresh();
  };
  // A document opened by its URL may not be on the page loaded: it is loaded by id.
  useRecordRoute({
    viewMode, selectedRecord: selected, data, loading: false, onOpen: open, onClose: close,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

  const crumbs = orderId ? orderCrumbs(filter) : [];
  if (viewMode === 'form') {
    return (
      <InvoiceForm
        use={use}
        record={selected}
        lookups={lookups}
        breadcrumbs={crumbs}
        records={data}
        onNavigateRecord={open}
        onNew={() => open(null)}
        onBack={close}
        onDeleted={close}
        onOpen={(id) => open({ id })}
        onSaved={(saved, created) => {
          setSelected(saved);
          if (created) notify.success('Draft created.');
          refresh();
        }}
      />
    );
  }
  return (
    <Box>
      {orderId && (
        <Box sx={{ mb: 1 }}>
          <Chip size="small" color="primary" variant="outlined" label={`${doc.order}: ${filter.label || ''}`} sx={{ fontSize: 'var(--font-sm)' }}
            onDelete={() => { invoiceFilter.clear(); setFilter(null); }} />
        </Box>
      )}
      <DynamicListView
        config={config}
        data={data}
        server={server}
        onRowsChange={setData}
        loading={!lookups.ready}
        onRowClick={open}
        onCreateClick={() => open(null)}
        onRefresh={refresh}
        breadcrumbs={[...(crumbs.length ? crumbs : [{ label: 'Accounting' }]), { label: doc.menu }]}
      />
    </Box>
  );
}
