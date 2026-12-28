import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid,
  IconButton, MenuItem, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { AddOutlined, CancelOutlined, DeleteOutline, PublishOutlined, UndoOutlined } from '@mui/icons-material';
import { DynamicListView, FormView } from '../common';
import Many2oneField from '../common/Many2oneField';
import { searchService } from '../../services/searchService';
import { invoiceUse, openInvoices } from '../../navigation/recordLinks';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { entryService } from '../../services/resources/accountService';
import { StateBar, actionSx, cellSx, errorText, fmtQty, headCellSx, sumQty } from '../inventory/stockShared';
import { ENTRY_STATES, ENTRY_STATE_COLORS, LINE_TYPES, amountOf, today, useAccountLookups } from './accountShared';

/**
 * Accounting > Journal Entries (backend: api/account.py /accounting/move/*, services/account/moves.py).
 * ACCOUNTING.md "Journal entries".
 *
 *   Draft     a manual entry: journal, date, lines (account, label, debit or credit); saved even when not balanced
 *   Post      checks the balance and the lock date, numbers it from the journal (CODE/year/number), freezes it
 *   Cancel    a draft that will not be posted (kept)
 *   Reverse   a posted manual entry: a new posted entry with debit and credit swapped (once, with a reason)
 *
 * Invoices and bills are in the same table but have their own screens (Accounting > Invoices / Bills).
 * Stock entries (made from the valuation layers) are read-only here: correct the stock instead.
 *
 * The list loads one page at a time from the server (POST /records/account_move/search; the totals are the
 * model's computed total_debit and total_credit); opening an entry loads it with its lines (GET /accounting/move/view/{id}).
 */
const listConfig = {
  title: 'Journal Entries',
  registryModel: 'account_move',
  subtitle: 'Manual entries and the entries of the stock valuation',
  primaryKey: 'id',
  createButtonText: 'New Entry',
  defaultOrderBy: 'date',
  defaultOrder: 'desc',
  searchGroupBys: ['journal_id', 'state', 'is_manual', 'partner_id', 'date'],
  searchFilters: [
    { key: 'draft', label: 'Draft', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'draft' }] } },
    { key: 'posted', label: 'Posted', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'posted' }] } },
    { key: 'cancel', label: 'Cancelled', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'cancel' }] } },
    { key: 'manual', label: 'Manual Entries', group: 'origin', domain: { match: 'all', conditions: [{ field: 'is_manual', operator: '=', value: true }] } },
    { key: 'stock', label: 'Stock Entries', group: 'origin', domain: { match: 'all', conditions: [{ field: 'is_manual', operator: '=', value: false }] } },
  ],
  columns: [
    { field: 'number', headerName: 'Number', width: 160, sortable: true },
    { field: 'date', headerName: 'Date', width: 110, sortable: true },
    { field: 'journal_label', headerName: 'Journal', width: 160, sortable: true },
    { field: 'ref', headerName: 'Reference', flex: 1.4 },
    { field: 'origin_label', headerName: 'Origin', width: 110 },
    { field: 'debit_label', headerName: 'Total Debit', width: 125, align: 'right', sortable: false },
    { field: 'credit_label', headerName: 'Total Credit', width: 125, align: 'right', sortable: false },
    { field: 'state_label', headerName: 'Status', width: 100, type: 'chip', chipColors: ENTRY_STATE_COLORS },
  ],
};

const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
const emptyLine = () => ({ account_id: null, partner_id: null, name: '', debit: '', credit: '', currency_id: null, amount_currency: '' });
const plain = (value) => fmtQty(value).replace(/,/g, '');
const headerOf = (r, defaultJournal) => ({
  journal_id: r?.journal_id || defaultJournal || '', date: r?.date || today(), ref: r?.ref || '',
  narration: r?.narration || '', partner_id: r?.partner_id || null,
});
const linesOf = (r) => (r?.line_ids || []).map((l) => ({
  ...l, debit: Number(l.debit) ? plain(l.debit) : '', credit: Number(l.credit) ? plain(l.credit) : '',
  amount_currency: Number(l.amount_currency) ? plain(l.amount_currency).replace('-', '') : '',
}));

function ReverseDialog({ open, entry, onClose, onDone }) {
  const [day, setDay] = useState(today());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (open) {
      setDay(today() < entry.date ? entry.date : today());
      setReason('');
      setError(null);
    }
  }, [open, entry]);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await entryService.reverse(entry.id, { date: day, reason }));
    } catch (err) {
      setError(errorText(err, 'The entry could not be reversed.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>Reverse {entry?.name}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>}
        <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
          A new posted entry swaps every debit and credit. The original entry stays as it is.
        </Typography>
        <TextField label="Reversal Date" type="date" size="small" value={day} onChange={(e) => setDay(e.target.value)} {...fieldSx} />
        <TextField label="Reason" size="small" required multiline value={reason} onChange={(e) => setReason(e.target.value)} {...fieldSx} />
      </DialogContent>
      <DialogActions>
        <Button size="small" sx={actionSx} onClick={onClose} disabled={busy}>Cancel</Button>
        <Button size="small" variant="contained" sx={actionSx} onClick={submit} disabled={busy || !reason.trim()}
          startIcon={busy ? <CircularProgress size={12} /> : null}>
          Reverse
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function EntryForm({ record, lookups, records, onNavigateRecord, onNew, onBack, onSaved, onDeleted, onOpenEntry }) {
  const notify = useNotify();
  const { can } = useAuth();
  const isNew = !record?.id;
  const state = record?.state || 'draft';
  const manual = isNew || record.is_manual;
  const editable = state === 'draft' && manual;
  const defaultJournal = (lookups.journals || []).find((j) => j.journal_type === 'general' && j.active !== false)?.id;
  const [header, setHeader] = useState(headerOf(record, defaultJournal));
  const [lines, setLines] = useState(linesOf(record));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [reversing, setReversing] = useState(false);
  const [productNames, setProductNames] = useState(() => new Map());

  // Names of the products of a stock entry's lines (one request), instead of the whole product list.
  useEffect(() => {
    const ids = (record?.line_ids || []).map((l) => l.product_id).filter(Boolean);
    if (!ids.length) return undefined;
    let alive = true;
    searchService.names('product', ids).then((names) => alive && setProductNames(new Map(names))).catch(() => {});
    return () => {
      alive = false;
    };
  }, [record]);
  const productName = (id) => (id ? productNames.get(id) ?? `#${id}` : '');

  useEffect(() => {
    setHeader(headerOf(record, defaultJournal));
    setLines(isNew ? [emptyLine(), emptyLine()] : linesOf(record));
    setDirty(false);
    setError(null);
  }, [record]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (defaultJournal) setHeader((h) => (h.journal_id ? h : { ...h, journal_id: defaultJournal }));
  }, [defaultJournal]);

  const canWrite = can('account_move', isNew ? 'create' : 'write') && editable;
  const change = (key, value) => { setHeader((h) => ({ ...h, [key]: value })); setDirty(true); };
  const changeLine = (index, key, value) => {
    setLines((prev) => prev.map((l, i) => {
      if (i !== index) return l;
      const next = { ...l, [key]: value };
      if (key === 'debit' && value !== '') next.credit = '';      // a line is a debit or a credit
      if (key === 'credit' && value !== '') next.debit = '';
      return next;
    }));
    setDirty(true);
  };
  const totalDebit = sumQty(lines.map((l) => amountOf(l.debit)));
  const totalCredit = sumQty(lines.map((l) => amountOf(l.credit)));
  const difference = sumQty([totalDebit, `-${totalCredit}`]);
  const balanced = Number(difference) === 0;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        journal_id: header.journal_id ? Number(header.journal_id) : null, date: header.date || null,
        ref: header.ref?.trim() || null, narration: header.narration?.trim() || null, partner_id: header.partner_id || null,
        line_ids: lines.filter((l) => l.account_id).map((l) => ({
          account_id: l.account_id, name: l.name?.trim() || null, debit: amountOf(l.debit), credit: amountOf(l.credit),
          partner_id: l.partner_id || null,
          ...(l.currency_id || l.amount_currency ? { currency_id: l.currency_id || null, amount_currency: amountOf(l.amount_currency) } : {}),
        })),
      };
      const saved = isNew ? await entryService.create(payload) : await entryService.update(record.id, payload);
      setDirty(false);
      onSaved(saved, isNew);
      return saved;
    } catch (err) {
      setError(errorText(err, 'The entry could not be saved.'));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const post = async () => {
    setBusy('post');
    setError(null);
    try {
      const current = dirty || isNew ? await save() : record;
      onSaved(await entryService.post(current.id), false);
      notify.success('Entry posted.');
    } catch (err) {
      if (err?.message) setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!window.confirm('Cancel this draft entry? It is kept, and cannot be posted any more.')) return;
    try {
      onSaved(await entryService.cancel(record.id), false);
      notify.success('Entry cancelled.');
    } catch (err) {
      setError(errorText(err, 'The entry could not be cancelled.'));
    }
  };

  const remove = async () => {
    if (!window.confirm('Delete this draft entry?')) return;
    try {
      await entryService.delete(record.id);
      notify.success('Entry deleted.');
      onDeleted();
    } catch (err) {
      setError(errorText(err, 'The entry could not be deleted.'));
    }
  };

  const canReverse = !isNew && state === 'posted' && record.is_manual && !record.reversal_id && !record.reversed_entry_id
    && can('account_move', 'cancel');
  const buttons = (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
      {editable && can('account_move', 'validate') && (
        <Button size="small" variant="contained" sx={actionSx} disabled={Boolean(busy)}
          startIcon={busy === 'post' ? <CircularProgress size={12} /> : <PublishOutlined sx={{ fontSize: 18 }} />}
          onClick={() => window.confirm('Post this entry? A posted entry cannot be changed: it can only be reversed.') && post()}>
          Post
        </Button>
      )}
      {canReverse && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} onClick={() => setReversing(true)}
          startIcon={<UndoOutlined sx={{ fontSize: 18 }} />}>
          Reverse
        </Button>
      )}
      {!isNew && editable && !dirty && can('account_move', 'write') && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} onClick={cancel} startIcon={<CancelOutlined sx={{ fontSize: 18 }} />}>
          Cancel
        </Button>
      )}
      {!isNew && editable && can('account_move', 'delete') && (
        <Button size="small" color="error" sx={actionSx} onClick={remove} startIcon={<DeleteOutline sx={{ fontSize: 18 }} />}>
          Delete
        </Button>
      )}
      <StateBar steps={['draft', 'posted']} labels={ENTRY_STATES} state={state} />
    </Box>
  );

  const accountOptions = lookups.options.activeAccounts;
  const accountOf = (id) => accountOptions.find((o) => o.value === id) || (id ? { value: id, label: lookups.name.account(id) } : null);
  const link = (id, text) => (
    <Button size="small" sx={{ ...actionSx, height: 26, px: 0.5, minWidth: 0 }} onClick={() => onOpenEntry(id)}>{text}</Button>
  );

  return (
    <FormView
      parentLabel="Journal Entries"
      onBack={onBack}
      recordName={isNew ? 'New Entry' : (record.name || 'Draft Entry')}
      onNew={onNew}
      records={records}
      currentIndex={isNew ? -1 : records.findIndex((r) => r.id === record.id)}
      onNavigateRecord={onNavigateRecord}
      isDirty={dirty}
      saving={saving}
      disabled={!canWrite}
      onSave={() => save().catch(() => {})}
      onDiscard={() => { setHeader(headerOf(record, defaultJournal)); setLines(isNew ? [emptyLine(), emptyLine()] : linesOf(record)); setDirty(false); }}
      error={error}
      extraRightSlot={buttons}
      record={isNew ? null : record}
      model="account_move"
    >
      {!manual && (
        <Alert severity="info" sx={{ mb: 2, fontSize: 'var(--font-sm)' }}>
          Stock entry, made from the stock valuation{record.stock_move_id ? ` (stock move #${record.stock_move_id})` : ''}
          {record.landed_cost_id ? ` (landed cost #${record.landed_cost_id})` : ''}. It is not edited or reversed by hand:
          correct the stock (return, adjustment, revaluation), which posts its own entry.
        </Alert>
      )}
      {record?.reversed_entry_id && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 'var(--font-sm)' }}>
          Reversal of {link(record.reversed_entry_id, 'the original entry')}{record.reversal_reason ? `: ${record.reversal_reason}` : ''}
        </Alert>
      )}
      {record?.reversal_id && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 'var(--font-sm)' }}>
          This entry is reversed by {link(record.reversal_id, 'its reversal')}.
        </Alert>
      )}
      <Grid container spacing={2.5}>
        <Grid item xs={12} md={4}>
          <TextField select label="Journal" size="small" fullWidth value={header.journal_id} disabled={!canWrite}
            onChange={(e) => change('journal_id', e.target.value)} {...fieldSx}>
            {lookups.options.journals.map((o) => <MenuItem key={o.value} value={o.value} sx={{ fontSize: 'var(--font-base)' }}>{o.label}</MenuItem>)}
            {header.journal_id && !lookups.options.journals.some((o) => o.value === header.journal_id) && (
              <MenuItem value={header.journal_id} sx={{ fontSize: 'var(--font-base)' }}>{lookups.name.journal(header.journal_id)}</MenuItem>
            )}
          </TextField>
        </Grid>
        <Grid item xs={12} md={2}>
          <TextField label="Accounting Date" type="date" size="small" fullWidth value={header.date} disabled={!canWrite}
            onChange={(e) => change('date', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} md={3}>
          <TextField label="Reference" size="small" fullWidth value={header.ref} disabled={!canWrite}
            onChange={(e) => change('ref', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} md={3}>
          <Many2oneField label="Partner" model="partner" disabled={!canWrite} value={header.partner_id}
            onChange={(id) => change('partner_id', id || null)} />
        </Grid>
      </Grid>

      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--text-primary)', mt: 2.5, mb: 1 }}>Journal Items</Typography>
      <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableRow>
              <TableCell sx={{ ...headCellSx, minWidth: 240 }}>Account</TableCell>
              <TableCell sx={{ ...headCellSx, minWidth: 150 }}>Partner</TableCell>
              <TableCell sx={{ ...headCellSx, minWidth: 180 }}>Label</TableCell>
              {!manual && <TableCell sx={headCellSx}>Product</TableCell>}
              {!manual && <TableCell sx={{ ...headCellSx, width: 130 }}>Type</TableCell>}
              <TableCell sx={{ ...headCellSx, width: 130 }} align="right">Debit</TableCell>
              <TableCell sx={{ ...headCellSx, width: 130 }} align="right">Credit</TableCell>
              <TableCell sx={{ ...headCellSx, width: 120 }} align="right">Amount in Currency</TableCell>
              <TableCell sx={{ ...headCellSx, width: 110 }}>Currency</TableCell>
              {canWrite && <TableCell sx={{ width: 40 }} />}
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.map((line, index) => (
              <TableRow key={line.id || `new-${index}`} hover>
                <TableCell sx={cellSx}>
                  {canWrite ? (
                    <Autocomplete size="small" options={accountOptions} value={accountOf(line.account_id)}
                      isOptionEqualToValue={(a, b) => a.value === b.value}
                      onChange={(_, v) => changeLine(index, 'account_id', v?.value || null)}
                      renderInput={(params) => <TextField {...params} variant="standard" placeholder="Account" />} />
                  ) : lookups.name.account(line.account_id)}
                </TableCell>
                <TableCell sx={cellSx}>
                  {(canWrite || line.partner_id) && (
                    <Many2oneField inline model="partner" placeholder="Partner" value={line.partner_id || ''} disabled={!canWrite}
                      onChange={(id) => changeLine(index, 'partner_id', id || null)} />
                  )}
                </TableCell>
                <TableCell sx={cellSx}>
                  {canWrite ? (
                    <TextField variant="standard" fullWidth value={line.name || ''} onChange={(e) => changeLine(index, 'name', e.target.value)}
                      InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                  ) : line.name}
                </TableCell>
                {!manual && <TableCell sx={cellSx}>{productName(line.product_id)}</TableCell>}
                {!manual && <TableCell sx={cellSx}>{LINE_TYPES[line.line_type] || line.line_type}</TableCell>}
                {['debit', 'credit'].map((side) => (
                  <TableCell key={side} sx={cellSx} align="right">
                    {canWrite ? (
                      <TextField variant="standard" value={line[side]} onChange={(e) => changeLine(index, side, e.target.value)}
                        inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                    ) : fmtQty(line[side])}
                  </TableCell>
                ))}
                <TableCell sx={cellSx} align="right">
                  {canWrite ? (
                    <TextField variant="standard" value={line.amount_currency} onChange={(e) => changeLine(index, 'amount_currency', e.target.value)}
                      inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                  ) : fmtQty(line.amount_currency)}
                </TableCell>
                <TableCell sx={cellSx}>
                  {(canWrite || line.currency_id) && (
                    <Many2oneField inline model="currency" placeholder="Currency" value={line.currency_id || ''} disabled={!canWrite}
                      onChange={(id) => changeLine(index, 'currency_id', id || null)} />
                  )}
                </TableCell>
                {canWrite && (
                  <TableCell sx={cellSx}>
                    <IconButton size="small" onClick={() => { setLines((prev) => prev.filter((_, i) => i !== index)); setDirty(true); }}>
                      <DeleteOutline sx={{ fontSize: 18 }} />
                    </IconButton>
                  </TableCell>
                )}
              </TableRow>
            ))}
            <TableRow sx={{ bgcolor: 'var(--bg-app)' }}>
              <TableCell sx={{ ...cellSx, fontWeight: 600 }} colSpan={manual ? 3 : 5}>Total</TableCell>
              <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{fmtQty(totalDebit)}</TableCell>
              <TableCell sx={{ ...cellSx, fontWeight: 600 }} align="right">{fmtQty(totalCredit)}</TableCell>
              <TableCell sx={cellSx} colSpan={2} />
              {canWrite && <TableCell sx={cellSx} />}
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
        {canWrite ? (
          <Button size="small" sx={actionSx} startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
            onClick={() => {
              // A new line proposes the amount that balances the entry.
              const line = emptyLine();
              if (!balanced) line[Number(difference) > 0 ? 'credit' : 'debit'] = plain(difference.replace('-', ''));
              setLines((prev) => [...prev, line]);
              setDirty(true);
            }}>
            Add a line
          </Button>
        ) : <span />}
        {!balanced && (
          <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--danger-text)' }}>
            Not balanced: the difference is <strong>{fmtQty(difference)}</strong>. Only a balanced entry can be posted.
          </Typography>
        )}
      </Box>
      <TextField label="Internal Note" size="small" fullWidth multiline minRows={2} sx={{ mt: 2 }} value={header.narration}
        disabled={!canWrite} onChange={(e) => change('narration', e.target.value)} {...fieldSx} />
      {record?.id && (
        <ReverseDialog open={reversing} entry={record} onClose={() => setReversing(false)}
          onDone={(reversal) => { setReversing(false); notify.success(`Reversed by ${reversal.name}.`); onOpenEntry(reversal.id); }} />
      )}
    </FormView>
  );
}

export default function JournalEntries() {
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const lookups = useAccountLookups();
  const [data, setData] = useState([]); // the entries on screen (record navigation in the form)
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  /** A server row shaped for the columns. */
  const mapRecord = useCallback((m) => ({
    ...m,
    number: m.name || '(draft)',
    journal_label: m.journal_id__display || lookups.name.journal(m.journal_id),
    origin_label: m.is_manual ? 'Manual' : 'Stock',
    debit_label: fmtQty(m.total_debit),
    credit_label: fmtQty(m.total_credit),
    state_label: ENTRY_STATES[m.state] || m.state,
  }), [lookups]);

  const server = useMemo(() => ({
    model: 'account_move',
    domain: [['move_type', '=', 'entry']],
    mapRecord,
    sortFields: { number: 'name', journal_label: 'journal_id', state_label: 'state' },
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [mapRecord, reloadKey, activeCompanyId]);

  /** Opens an entry with its lines and reversal (the list rows have neither). */
  const openEntry = async (id) => {
    try {
      const entry = await entryService.getById(id);
      if (entry.move_type !== 'entry') { // an invoice or a bill: it has its own screen
        openInvoices(invoiceUse(entry.move_type), null, id);
        return;
      }
      setSelected(entry);
      setViewMode('form');
    } catch (err) {
      notify.error(errorText(err, 'The entry could not be opened.'));
    }
  };
  const open = (row) => {
    if (row?.id) {
      openEntry(row.id);
      return;
    }
    setSelected(null);
    setViewMode('form');
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    refresh();
  };
  // An entry opened by its URL may not be on the page loaded: it is loaded by id.
  useRecordRoute({
    viewMode, selectedRecord: selected, data, loading: false, onOpen: open, onClose: close,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

  if (viewMode === 'form') {
    return (
      <EntryForm
        record={selected}
        lookups={lookups}
        records={data}
        onNavigateRecord={open}
        onNew={() => open(null)}
        onBack={close}
        onDeleted={close}
        onOpenEntry={openEntry}
        onSaved={(saved, created) => {
          setSelected(saved);
          if (created) notify.success('Entry created.');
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
      loading={!lookups.ready}
      onRowClick={open}
      onCreateClick={() => open(null)}
      onRefresh={refresh}
      breadcrumbs={[{ label: 'Accounting' }, { label: 'Journal Entries' }]}
    />
  );
}
