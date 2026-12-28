import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Grid, Table, TableBody,
  TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import Many2manyField from '../common/Many2manyField';
import Many2oneField from '../common/Many2oneField';
import { taxService } from '../../services/resources/accountService';
import { actionSx, cellSx, errorText, fmtQty, headCellSx } from '../inventory/stockShared';
import { today } from './accountShared';

/**
 * Taxes and totals of the lines of a document: shared by sales orders, purchase orders, invoices and bills.
 * Nothing is computed here: POST /taxes/preview gives the taxes, amounts and totals of what is on screen
 * (services/account/taxes.py), with the same code that computes them when the document is saved.
 *
 * useDocumentTaxes({ use, record, header, setHeader, lines, setLines, date, enabled })
 *   header    { partner_id, company_id, currency_id, fiscal_position_id }
 *   lines     [{ key, product_id, quantity, price_unit, discount, tax_ids }]; tax_ids null: the server gives the
 *             default taxes of the product (after the fiscal position), which are then put on the line
 *   returns   { totals, line(key), error, detecting, detectPosition(), positionChanged() }
 *
 *   detectPosition    call it when the customer / vendor or the company changes: the automatic fiscal position is
 *                     looked up, and when it is another one the lines take their taxes again
 *   positionChanged   call it when a fiscal position is chosen by hand
 * Taxes chosen by hand on a line while editing (tax_manual) stay.
 */
const PAUSE_MS = 250;
const number = (value) => Number(value) || 0;
const asId = (value) => (value ? Number(value) : null);

export function useDocumentTaxes({ use, record, header, setHeader, lines, setLines, date = null, enabled = true }) {
  const [result, setResult] = useState(null); // { totals, byKey }
  const [error, setError] = useState(null);
  const [detecting, setDetecting] = useState(false);
  const answered = useRef(null); // what the amounts on screen were asked for

  // A new document that already has a customer (e.g. from a CRM opportunity) starts with their fiscal position.
  useEffect(() => {
    setDetecting(Boolean(!record?.id && record?.partner_id));
  }, [record]);

  const requestOf = (positionId, auto, taxesOf) => ({
    use, company_id: asId(header.company_id), partner_id: asId(header.partner_id), currency_id: asId(header.currency_id),
    date: date || null, fiscal_position_id: positionId, auto_position: auto,
    lines: lines.map((line) => ({
      product_id: asId(line.product_id), quantity: number(line.quantity), price_unit: number(line.price_unit),
      discount: Math.min(Math.max(number(line.discount), 0), 100), tax_ids: taxesOf(line),
    })),
  });
  const keys = lines.map((line) => line.key);
  const signature = (request) => JSON.stringify([request, keys]);
  const positionId = asId(header.fiscal_position_id);
  const request = requestOf(positionId, detecting, (line) => line.tax_ids ?? null);
  const asked = signature(request);

  useEffect(() => {
    if (!enabled || answered.current === asked) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const answer = await taxService.preview(request);
        if (cancelled) return;
        const byKey = new Map(keys.map((key, index) => [key, answer.lines[index]]));
        setError(null);
        setResult({ totals: answer, byKey });
        if (detecting) {
          setDetecting(false);
          if (answer.fiscal_position_id !== positionId) {
            setHeader((prev) => ({ ...prev, fiscal_position_id: answer.fiscal_position_id || '' }));
            setLines((prev) => prev.map((line) => (line.tax_manual ? line : { ...line, tax_ids: null })));
            return; // asked again with the new position
          }
        }
        // The taxes found go on their lines; the question this makes is already answered.
        answered.current = signature(requestOf(positionId, false, (line) => byKey.get(line.key).tax_ids));
        setLines((prev) => (prev.some((line) => line.tax_ids == null)
          ? prev.map((line) => (line.tax_ids == null && byKey.has(line.key) ? { ...line, tax_ids: byKey.get(line.key).tax_ids } : line))
          : prev));
      } catch (err) {
        if (!cancelled) setError(errorText(err, 'The totals could not be computed.'));
      }
    }, PAUSE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [asked, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const detectPosition = useCallback(() => setDetecting(true), []);
  const positionChanged = useCallback(() => {
    setDetecting(false);
    setLines((prev) => prev.map((line) => (line.tax_manual ? line : { ...line, tax_ids: null })));
  }, [setLines]);
  return { totals: result?.totals || null, line: (key) => result?.byKey.get(key), error, detecting, detectPosition, positionChanged };
}

/** The taxes of a line for the API; left out while unknown: the server takes the default ones. */
export const taxPayload = (line) => (Array.isArray(line.tax_ids) ? { tax_ids: line.tax_ids.map(Number) } : {});

/** moneyOf('₹', 2)(1180) -> "₹ 1,180.00": an amount with the decimals of its currency. */
export const moneyOf = (symbol, places = 2) => (value) => `${symbol ? `${symbol} ` : ''}${Number(value || 0).toLocaleString('en-US', {
  minimumFractionDigits: places, maximumFractionDigits: places })}`;

/** The Taxes cell of a line: taxes of the document's use and company. */
export function TaxCell({ use, companyId, line, onChange, disabled }) {
  return (
    <Many2manyField inline model="account_tax" placeholder="Taxes" value={line.tax_ids || []} disabled={disabled}
      domain={[['type_tax_use', '=', use], ['active', '=', true], ...(companyId ? [['company_id', '=', Number(companyId)]] : [])]}
      onChange={(ids) => onChange(ids.map(Number))} />
  );
}

/** Fiscal Position and Payment Terms of a document (two Grid items). */
export function FiscalFields({ header, onPosition, onTerm, disabled, size = { xs: 12, sm: 6 } }) {
  const company = header.company_id ? [['company_id', '=', Number(header.company_id)]] : [];
  return (
    <>
      <Grid item {...size}>
        <Many2oneField label="Fiscal Position" model="account_fiscal_position" value={header.fiscal_position_id || ''} disabled={disabled}
          domain={[['active', '=', true], ...company]} onChange={(id) => onPosition(id || '')} />
      </Grid>
      <Grid item {...size}>
        <Many2oneField label="Payment Terms" model="account_payment_term" value={header.payment_term_id || ''} disabled={disabled}
          domain={[['active', '=', true]]} onChange={(id) => onTerm(id || '')} />
      </Grid>
    </>
  );
}

const Row = ({ label, value, strong }) => (
  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 3, mb: 0.5 }}>
    <Typography sx={{ fontSize: strong ? 'var(--font-base)' : 'var(--font-sm)', fontWeight: strong ? 700 : 400, color: strong ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{label}</Typography>
    <Typography sx={{ fontSize: strong ? 'var(--font-base)' : 'var(--font-sm)', fontWeight: strong ? 700 : 600, color: strong ? 'var(--color-primary)' : 'var(--text-primary)' }}>{value}</Typography>
  </Box>
);

/** Untaxed amount, the taxes by group, total (and the amount due of an invoice). */
export function TotalsBox({ totals, money, error, due }) {
  return (
    <Box sx={{ minWidth: 260, border: '1px solid var(--border-color)', borderRadius: 1.5, p: 2, bgcolor: 'var(--bg-app)' }}>
      <Row label="Untaxed Amount:" value={money(totals?.amount_untaxed)} />
      {(totals?.tax_totals || []).map((tax) => <Row key={tax.name} label={`${tax.name}:`} value={money(tax.amount)} />)}
      <Row label="Total Tax:" value={money(totals?.amount_tax)} />
      <Divider sx={{ my: 0.5 }} />
      <Row strong label="Total Amount:" value={money(totals?.amount_total)} />
      {due !== undefined && <Row strong label="Amount Due:" value={money(due)} />}
      {error && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--danger-text)', maxWidth: 260 }}>{error}</Typography>}
    </Box>
  );
}

/**
 * Create Invoice / Create Bill of an order: the quantities left (the server computes them from each product's
 * policy), which may be lowered to invoice a part. onCreate(body) -> the created draft.
 */
export function CreateDocumentDialog({ open, word, lines, onClose, onCreate, onCreated }) {
  const [quantities, setQuantities] = useState({});
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!open) return;
    setQuantities(Object.fromEntries(lines.map((line) => [line.id, String(line.qty_to_invoice)])));
    setDate(today());
    setError(null);
  }, [open, lines]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const chosen = lines.filter((line) => number(quantities[line.id]) > 0)
        .map((line) => ({ line_id: line.id, quantity: String(quantities[line.id]) }));
      onCreated(await onCreate({ invoice_date: date || null, lines: chosen }));
    } catch (err) {
      setError(errorText(err, `The ${word.toLowerCase()} could not be created.`));
    } finally {
      setBusy(false);
    }
  };
  const any = lines.some((line) => number(quantities[line.id]) > 0);
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>Create {word}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>}
        <TextField label={`${word} Date`} type="date" size="small" value={date} onChange={(e) => setDate(e.target.value)} sx={{ width: 200 }}
          InputProps={{ sx: { fontSize: 'var(--font-base)' } }} InputLabelProps={{ shrink: true, sx: { fontSize: 'var(--font-sm)' } }} />
        <Table size="small">
          <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableRow>
              <TableCell sx={headCellSx}>Product</TableCell>
              <TableCell sx={headCellSx} align="right">Ordered</TableCell>
              <TableCell sx={headCellSx} align="right">Already {word === 'Bill' ? 'Billed' : 'Invoiced'}</TableCell>
              <TableCell sx={{ ...headCellSx, width: 130 }} align="right">To {word}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell sx={cellSx}>{line.description || `Product #${line.product_id}`}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(line.quantity)}</TableCell>
                <TableCell sx={cellSx} align="right">{fmtQty(line.qty_invoiced)}</TableCell>
                <TableCell sx={cellSx} align="right">
                  <TextField variant="standard" type="number" value={quantities[line.id] ?? ''}
                    inputProps={{ min: 0, max: line.qty_to_invoice, step: 'any', style: { textAlign: 'right' } }}
                    onChange={(e) => setQuantities((prev) => ({ ...prev, [line.id]: e.target.value }))}
                    InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>A draft is created: check it, then post it.</Typography>
      </DialogContent>
      <DialogActions>
        <Button size="small" sx={actionSx} onClick={onClose} disabled={busy}>Cancel</Button>
        <Button size="small" variant="contained" sx={actionSx} onClick={submit} disabled={busy || !any}
          startIcon={busy ? <CircularProgress size={12} /> : null}>
          Create Draft {word}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
