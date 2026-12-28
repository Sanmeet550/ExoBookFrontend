import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Checkbox, CircularProgress, FormControlLabel, Paper, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { PostAddOutlined, RefreshOutlined } from '@mui/icons-material';
import { DynamicListView, FilterBar, PageHeader } from '../common';
import Many2oneField from '../common/Many2oneField';
import { searchService } from '../../services/searchService';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { accountingReportService } from '../../services/resources/accountService';
import { actionSx, cellSx, errorText, fmtQty, headCellSx, sumQty } from '../inventory/stockShared';
import { ACCOUNT_TYPES, LINE_TYPES, labelOf, today, useAccountLookups } from './accountShared';

/**
 * Accounting reports (backend: api/account.py, services/account/reports.py). ACCOUNTING.md "Reports".
 *
 *   Journal Items   the posted journal items (general ledger), by account, product and dates
 *   Trial Balance   per account: balance before the period, debit and credit in it, balance at its end;
 *                   with the stock check (stock value from the valuation layers = the stock valuation accounts)
 */
const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
const isZero = (value) => !/[1-9]/.test(String(value ?? '0'));

// ---------------------------------------------------------------- journal items
const itemsConfig = {
  title: 'Journal Items',
  registryModel: 'account_move',
  subtitle: 'Posted journal items (general ledger)',
  primaryKey: 'id',
  readOnly: true,
  columns: [
    { field: 'date', headerName: 'Date', width: 105, sortable: true },
    { field: 'move_name', headerName: 'Entry', width: 150, sortable: true },
    { field: 'account_label', headerName: 'Account', flex: 1.3, sortable: true },
    { field: 'label', headerName: 'Label', flex: 1.4 },
    { field: 'product_label', headerName: 'Product', flex: 1 },
    { field: 'type_label', headerName: 'Type', width: 120 },
    { field: 'debit_label', headerName: 'Debit', width: 115, align: 'right' },
    { field: 'credit_label', headerName: 'Credit', width: 115, align: 'right' },
    { field: 'state_label', headerName: 'Status', width: 85 },
  ],
};

export function JournalItems() {
  const { activeCompanyId } = useCompany();
  const lookups = useAccountLookups();
  const [rows, setRows] = useState([]);
  const [filters, setFilters] = useState({ account_id: null, product_id: null, date_from: '', date_to: '', include_draft: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [productNames, setProductNames] = useState(() => new Map());

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await accountingReportService.ledger({ ...filters, include_draft: filters.include_draft || undefined }));
    } catch (err) {
      setError(errorText(err, 'Failed to load the journal items.'));
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Names of the products of the items shown (one request), instead of the whole product list.
  useEffect(() => {
    const ids = rows.map((l) => l.product_id).filter(Boolean);
    if (!ids.length) return undefined;
    let alive = true;
    searchService.names('product', ids).then((names) => alive && setProductNames(new Map(names))).catch(() => {});
    return () => {
      alive = false;
    };
  }, [rows]);
  const productName = (id) => (id ? productNames.get(id) ?? `#${id}` : '');

  const set = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  const data = rows.map((l) => ({
    ...l,
    move_name: l.move_name || '(draft)',
    account_label: lookups.name.account(l.account_id),
    label: l.name || l.ref || '',
    product_label: productName(l.product_id),
    type_label: LINE_TYPES[l.line_type] || l.line_type,
    debit_label: isZero(l.debit) ? '' : fmtQty(l.debit),
    credit_label: isZero(l.credit) ? '' : fmtQty(l.credit),
    state_label: l.state === 'posted' ? 'Posted' : 'Draft',
  }));
  const totalDebit = sumQty(rows.map((l) => l.debit));
  const totalCredit = sumQty(rows.map((l) => l.credit));
  const option = (list, id) => list.find((o) => o.value === id) || null;

  return (
    <Box>
      <DynamicListView
        config={itemsConfig}
        filterBar={(
          <FilterBar>
            <Autocomplete size="small" sx={{ width: 260 }} options={lookups.options.accounts} value={option(lookups.options.accounts, filters.account_id)}
              isOptionEqualToValue={(a, b) => a.value === b.value} onChange={(_, v) => set('account_id', v?.value || null)}
              renderInput={(params) => <TextField {...params} label="Account" InputLabelProps={{ shrink: true, sx: { fontSize: 'var(--font-sm)' } }} />} />
            <Box sx={{ width: 220 }}>
              <Many2oneField label="Product" model="product" value={filters.product_id} fontSize="var(--font-base)"
                onChange={(id) => set('product_id', id || null)} />
            </Box>
            <TextField label="From" type="date" size="small" sx={{ width: 150 }} value={filters.date_from} onChange={(e) => set('date_from', e.target.value)} {...fieldSx} />
            <TextField label="To" type="date" size="small" sx={{ width: 150 }} value={filters.date_to} onChange={(e) => set('date_to', e.target.value)} {...fieldSx} />
            <FormControlLabel sx={{ '& .MuiFormControlLabel-label': { fontSize: 'var(--font-base)' } }}
              control={<Checkbox size="small" checked={filters.include_draft} onChange={(e) => set('include_draft', e.target.checked)} />}
              label="Include drafts" />
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)', ml: 'auto' }}>
              Debit <strong>{fmtQty(totalDebit)}</strong> · Credit <strong>{fmtQty(totalCredit)}</strong>
              {filters.account_id ? <> · Balance <strong>{fmtQty(sumQty([totalDebit, `-${totalCredit}`]))}</strong></> : null}
            </Typography>
          </FilterBar>
        )}
        data={data}
        loading={loading || !lookups.ready}
        error={error}
        onRefresh={loadData}
        breadcrumbs={[{ label: 'Accounting' }, { label: 'Journal Items' }]}
      />
    </Box>
  );
}

// ---------------------------------------------------------------- trial balance
function StockCheck({ at, reload, onPosted }) {
  const notify = useNotify();
  const { can } = useAuth();
  const [check, setCheck] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    accountingReportService.stockCheck({ at: at || undefined })
      .then((result) => alive && (setCheck(result), setError(null)))
      .catch((err) => alive && setError(errorText(err, 'The stock check failed.')));
    return () => {
      alive = false;
    };
  }, [at, reload]);

  const postMissing = async () => {
    if (!window.confirm('Create the stock journal entries of the valuation layers that have none (layers made before accounting)?')) return;
    setBusy(true);
    try {
      const result = await accountingReportService.postMissing();
      notify.success(result.entries ? `${result.entries} stock entr${result.entries === 1 ? 'y' : 'ies'} created.` : 'Every valuation layer already has its entry.');
      onPosted();
    } catch (err) {
      setError(errorText(err, 'The stock entries could not be created.'));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert severity="error" sx={{ mb: 2, fontSize: 'var(--font-base)' }}>{error}</Alert>;
  if (!check) return null;
  const agrees = isZero(check.difference);
  return (
    <Alert severity={agrees ? 'success' : 'warning'} sx={{ mb: 2, fontSize: 'var(--font-base)', alignItems: 'center' }}
      action={!isZero(check.layers_without_entry) && can('account_move', 'approve') ? (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} onClick={postMissing} disabled={busy}
          startIcon={busy ? <CircularProgress size={12} /> : <PostAddOutlined sx={{ fontSize: 18 }} />}>
          Post Missing Stock Entries
        </Button>
      ) : null}>
      Stock value (valuation layers) <strong>{fmtQty(check.stock_value)}</strong> · Stock valuation accounts{' '}
      <strong>{fmtQty(check.accounting_value)}</strong>
      {agrees ? ' · they agree.' : <> · difference <strong>{fmtQty(check.difference)}</strong>.</>}
      {!isZero(check.draft_value) && <> Draft stock entries: {fmtQty(check.draft_value)} (post them).</>}
      {!isZero(check.layers_without_entry) && (
        <> {check.layers_without_entry} valuation layer(s) without an entry, value {fmtQty(check.value_without_entry)}.</>
      )}
    </Alert>
  );
}

export function TrialBalance() {
  const { activeCompanyId } = useCompany();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState(today());
  const [includeDraft, setIncludeDraft] = useState(false);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await accountingReportService.trialBalance({
        date_from: dateFrom || undefined, date_to: dateTo || undefined, include_draft: includeDraft || undefined,
      }));
    } catch (err) {
      setError(errorText(err, 'Failed to load the trial balance.'));
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, dateFrom, dateTo, includeDraft, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const total = (key) => sumQty(rows.map((r) => r[key]));
  const amount = (value) => (isZero(value) ? '' : fmtQty(value));
  return (
    <Box>
      <PageHeader
        title="Trial Balance"
        actions={(
          <Button variant="outlined" onClick={() => setReload((n) => n + 1)}
            startIcon={<RefreshOutlined sx={{ fontSize: 18 }} />}>
            Refresh
          </Button>
        )}
      />
      <FilterBar>
        <TextField label="From (opening before)" type="date" size="small" sx={{ width: 170 }} value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)} {...fieldSx} />
        <TextField label="To" type="date" size="small" sx={{ width: 150 }} value={dateTo} onChange={(e) => setDateTo(e.target.value)} {...fieldSx} />
        <FormControlLabel sx={{ '& .MuiFormControlLabel-label': { fontSize: 'var(--font-base)' } }}
          control={<Checkbox size="small" checked={includeDraft} onChange={(e) => setIncludeDraft(e.target.checked)} />}
          label="Include drafts" />
      </FilterBar>
      <StockCheck at={dateTo} reload={reload} onPosted={() => setReload((n) => n + 1)} />
      {error && <Alert severity="error" sx={{ mb: 2, fontSize: 'var(--font-base)' }}>{error}</Alert>}
      <TableContainer component={Paper} variant="outlined" sx={{ borderColor: 'var(--border-color)', borderRadius: 'var(--radius-lg)' }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableRow>
              <TableCell sx={{ ...headCellSx, width: 100 }}>Code</TableCell>
              <TableCell sx={headCellSx}>Account</TableCell>
              <TableCell sx={{ ...headCellSx, width: 170 }}>Type</TableCell>
              <TableCell sx={{ ...headCellSx, width: 140 }} align="right">Opening Balance</TableCell>
              <TableCell sx={{ ...headCellSx, width: 130 }} align="right">Debit</TableCell>
              <TableCell sx={{ ...headCellSx, width: 130 }} align="right">Credit</TableCell>
              <TableCell sx={{ ...headCellSx, width: 140 }} align="right">Ending Balance</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading && (
              <TableRow><TableCell colSpan={7} align="center" sx={{ py: 3 }}><CircularProgress size={18} /></TableCell></TableRow>
            )}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ ...cellSx, py: 3, color: 'var(--text-muted)' }}>No posted journal items in the period.</TableCell>
              </TableRow>
            )}
            {!loading && rows.map((r) => (
              <TableRow key={r.account_id} hover>
                <TableCell sx={cellSx}>{r.code}</TableCell>
                <TableCell sx={cellSx}>{r.name}</TableCell>
                <TableCell sx={cellSx}>{labelOf(ACCOUNT_TYPES, r.account_type)}</TableCell>
                <TableCell sx={cellSx} align="right">{amount(r.opening_balance)}</TableCell>
                <TableCell sx={cellSx} align="right">{amount(r.debit)}</TableCell>
                <TableCell sx={cellSx} align="right">{amount(r.credit)}</TableCell>
                <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{fmtQty(r.balance)}</TableCell>
              </TableRow>
            ))}
            {!loading && rows.length > 0 && (
              <TableRow sx={{ bgcolor: 'var(--bg-app)' }}>
                <TableCell sx={{ ...cellSx, fontWeight: 700 }} colSpan={3}>Total</TableCell>
                <TableCell sx={{ ...cellSx, fontWeight: 700 }} align="right">{fmtQty(total('opening_balance'))}</TableCell>
                <TableCell sx={{ ...cellSx, fontWeight: 700 }} align="right">{fmtQty(total('debit'))}</TableCell>
                <TableCell sx={{ ...cellSx, fontWeight: 700 }} align="right">{fmtQty(total('credit'))}</TableCell>
                <TableCell sx={{ ...cellSx, fontWeight: 700 }} align="right">{fmtQty(total('balance'))}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mt: 1 }}>
        Balances are debit minus credit. Debit and credit totals are equal and the balances add up to zero: every entry is balanced.
      </Typography>
    </Box>
  );
}
