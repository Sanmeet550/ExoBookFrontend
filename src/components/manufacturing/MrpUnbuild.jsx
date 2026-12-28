import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Link, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow,
  TextField, Typography,
} from '@mui/material';
import { SimpleScreen } from '../inventory/StockConfiguration';
import { ActionDialog } from '../inventory/Valuation';
import { actionSx, cellSx, errorText, fmtQty, headCellSx } from '../inventory/stockShared';
import { moneyOf } from '../accounting/documentLines';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { productionService, unbuildService, workorderService } from '../../services/resources/mrpService';
import { navigate } from '../../navigation/router';
import { formatDate, formatDateTime } from '../../utils/dateTime';
import { scrapChoices, unbuildPayload } from './mrpShared';

/**
 * Manufacturing phase 7 (backend services/mrp/scrap.py, unbuild.py; MANUFACTURING.md "Scrap, unbuild and
 * subcontracting"): the Scrap tab of a manufacturing order, its Unbuild dialog and Manufacturing > Unbuild Orders.
 */
const money = moneyOf('', 2);
const smallSx = { fontSize: 'var(--font-base)' };
const SCRAPPABLE = ['confirmed', 'progress', 'to_close', 'done'];

function useCompanyDomain() {
  const { activeCompanyId } = useCompany();
  return activeCompanyId ? [['company_id', '=', Number(activeCompanyId)]] : [];
}

// ---------------------------------------------------------------- scrap
function ScrapDialog({ production, onClose, onDone }) {
  const [moves, setMoves] = useState(null);
  const [orders, setOrders] = useState([]);
  const [values, setValues] = useState({ product_id: '', scrap_qty: '1', workorder_id: '', note: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const done = production.state === 'done';
  useEffect(() => {
    productionService.moves(production.id).then(setMoves)
      .catch((err) => setError(errorText(err, 'The order\'s products could not be loaded.')));
    if (!done) workorderService.list({ production_id: production.id }).then(setOrders).catch(() => setOrders([]));
  }, [production.id, done]);
  const choices = moves ? scrapChoices(moves, done) : [];
  const set = (key, value) => { setValues((v) => ({ ...v, [key]: value })); setError(null); };
  const submit = async () => {
    setBusy(true);
    try {
      const body = { product_id: Number(values.product_id), scrap_qty: String(values.scrap_qty), note: values.note || null,
        workorder_id: values.workorder_id ? Number(values.workorder_id) : null };
      onDone(await productionService.scrap(production.id, body));
    } catch (err) {
      setError(errorText(err, 'The scrap could not be done.'));
    } finally {
      setBusy(false);
    }
  };
  const field = { size: 'small', InputLabelProps: { shrink: true } };
  return (
    <ActionDialog open title={`Scrap from ${production.name}`} submitLabel="Scrap" busy={busy} error={error}
      onClose={onClose} onSubmit={submit}>
      {!moves ? <CircularProgress size={16} /> : (
        <>
          <TextField {...field} select label={done ? 'Product' : 'Component'} value={values.product_id}
            onChange={(e) => set('product_id', e.target.value)}>
            {choices.map((c) => <MenuItem key={c.product_id} value={c.product_id} sx={smallSx}>{c.label}</MenuItem>)}
          </TextField>
          <TextField {...field} type="number" label="Quantity" value={values.scrap_qty} inputProps={{ min: 0, step: 'any' }}
            onChange={(e) => set('scrap_qty', e.target.value)} />
          {!done && orders.length > 0 && (
            <TextField {...field} select label="Work order (optional)" value={values.workorder_id}
              onChange={(e) => set('workorder_id', e.target.value)}>
              <MenuItem value="" sx={smallSx}>None</MenuItem>
              {orders.map((o) => <MenuItem key={o.id} value={o.id} sx={smallSx}>{o.name}</MenuItem>)}
            </TextField>
          )}
          <TextField {...field} label="Reason" value={values.note} multiline minRows={2} required
            onChange={(e) => set('note', e.target.value)} />
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary' }}>
            {done
              ? 'Scrapped from the order\'s finished location, at the product\'s cost (Scrap and Losses).'
              : 'Scrapped from the order\'s component location, at the component\'s cost (Scrap and Losses). The order '
                + 'still needs its components: what it had reserved is reserved again as far as stock allows.'}
          </Typography>
        </>
      )}
    </ActionDialog>
  );
}

/** The Scrap tab of a manufacturing order: its scrap orders and their value, and the Scrap button. */
export function ScrapTab({ production, onChanged }) {
  const notify = useNotify();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => {
    productionService.scraps(production.id).then(setRows)
      .catch((err) => setError(errorText(err, 'The scrap orders could not be loaded.')));
  }, [production.id]);
  useEffect(() => { load(); }, [load, production.updated_at]);
  const canScrap = SCRAPPABLE.includes(production.state) && !(production.subcontractor_id && production.state !== 'done');
  if (error) return <Alert severity="error" sx={smallSx}>{error}</Alert>;
  if (!rows) return <CircularProgress size={16} />;
  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        {canScrap && <Button size="small" variant="outlined" color="error" sx={actionSx} onClick={() => setOpen(true)}>Scrap</Button>}
        <Typography sx={{ ...smallSx, color: 'text.secondary' }}>
          {rows.length ? `${rows.length} scrap order${rows.length > 1 ? 's' : ''}, ${money(rows.reduce((t, r) => t + Number(r.value), 0))}`
            : 'Nothing scrapped from this order.'}
        </Typography>
      </Stack>
      {rows.length > 0 && (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {['Reference', 'Product', 'Quantity', 'Lot', 'Work Order', 'Reason', 'Date', 'Value'].map((h) => (
                  <TableCell key={h} align={h === 'Value' || h === 'Quantity' ? 'right' : 'left'} sx={headCellSx}>{h}</TableCell>))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell sx={cellSx}>
                    <Link component="button" underline="hover" sx={smallSx} onClick={() => navigate(['inventory', 'scrap', String(r.id)])}>{r.name}</Link>
                  </TableCell>
                  <TableCell sx={cellSx}>{r.product_name}</TableCell>
                  <TableCell align="right" sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{fmtQty(r.scrap_qty)} {r.uom_name}</TableCell>
                  <TableCell sx={cellSx}>{r.lot_name || ''}</TableCell>
                  <TableCell sx={cellSx}>{r.workorder_name || ''}</TableCell>
                  <TableCell sx={cellSx}>{r.reason_name || r.note || ''}</TableCell>
                  <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatDateTime(r.date_done, '')}</TableCell>
                  <TableCell align="right" sx={cellSx}>{money(r.value)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
      {open && (
        <ScrapDialog production={production} onClose={() => setOpen(false)}
          onDone={(row) => { setOpen(false); notify.success(`${row.name}: scrapped.`); load(); onChanged?.(); }} />
      )}
    </Box>
  );
}

// ---------------------------------------------------------------- unbuild
/** Unbuild a done order: creates the unbuild order and validates it (the product and its lot come from the order). */
export function UnbuildDialog({ production, onClose, onDone }) {
  const [moves, setMoves] = useState(null);
  const [values, setValues] = useState({ product_qty: '1', lot_id: production.lot_producing_id || '', note: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    productionService.moves(production.id).then(setMoves).catch(() => setMoves({ products: [] }));
  }, [production.id]);
  const main = moves?.products.find((m) => !m.byproduct_id);
  const lots = main ? main.lines.filter((l) => l.lot_id) : [];
  const set = (key, value) => { setValues((v) => ({ ...v, [key]: value })); setError(null); };
  const submit = async () => {
    setBusy(true);
    let created = null;
    try {
      created = await unbuildService.create(unbuildPayload({ ...values, production_id: production.id }, false));
      onDone(await unbuildService.validate(created.id));
    } catch (err) {
      const text = errorText(err, 'The unbuild could not be done.');
      setError(created ? `${text} ${created.name} stays a draft in Unbuild Orders.` : text);
    } finally {
      setBusy(false);
    }
  };
  const field = { size: 'small', InputLabelProps: { shrink: true } };
  return (
    <ActionDialog open title={`Unbuild from ${production.name}`} submitLabel="Unbuild" busy={busy} error={error}
      onClose={onClose} onSubmit={submit}>
      <TextField {...field} type="number" label={`Quantity (made: ${fmtQty(production.qty_produced)})`} value={values.product_qty}
        inputProps={{ min: 0, step: 'any' }} onChange={(e) => set('product_qty', e.target.value)} />
      {main?.tracking && main.tracking !== 'none' && lots.length > 0 && (
        <TextField {...field} select label="Lot / serial number" value={values.lot_id} onChange={(e) => set('lot_id', e.target.value)}>
          {lots.map((l) => <MenuItem key={l.lot_id} value={l.lot_id} sx={smallSx}>{l.lot_name}</MenuItem>)}
        </TextField>
      )}
      <TextField {...field} label="Note (optional)" value={values.note} onChange={(e) => set('note', e.target.value)} />
      <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary' }}>
        The product (and its by-products) leaves Stock; the components the order consumed come back with their lots, at
        the cost they were consumed at. What the product carried besides (labour, overhead) goes to Production Variances.
      </Typography>
    </ActionDialog>
  );
}

function UnbuildPanel({ record }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    setError(null);
    setData(null);
    unbuildService.analysis(record.id).then((d) => alive && setData(d))
      .catch((err) => alive && setError(errorText(err, 'The unbuild could not be analysed.')));
    return () => { alive = false; };
  }, [record]);
  if (error) return <Alert severity="warning" sx={{ ...smallSx, mt: 2 }}>{error}</Alert>;
  if (!data) return <CircularProgress size={16} sx={{ mt: 2 }} />;
  const draft = data.state === 'draft';
  const lines = draft
    ? data.plan.map((p, i) => ({ key: i, direction: p.direction, product_name: p.product_name, quantity: p.quantity,
      lots: '', value: p.unit_cost === null || p.unit_cost === undefined ? '' : `${money(p.unit_cost)} each` }))
    : data.moves.map((m) => ({ key: m.move_id, direction: m.direction, product_name: m.product_name,
      quantity: `${fmtQty(m.quantity)} ${m.uom_name || ''}`, lots: m.lot_names.join(', '), value: money(m.value) }));
  return (
    <Box sx={{ mt: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 2 }}>
      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, mb: 0.5 }}>
        {draft ? 'What the unbuild will do' : 'What the unbuild did'}
      </Typography>
      <Table size="small" sx={{ maxWidth: 760, mb: draft ? 0 : 2 }}>
        <TableHead>
          <TableRow>
            {['', 'Product', 'Quantity', 'Lots', draft ? 'Unit Cost' : 'Value'].map((h) => (
              <TableCell key={h} align={h === 'Value' || h === 'Unit Cost' ? 'right' : 'left'} sx={headCellSx}>{h}</TableCell>))}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((l) => (
            <TableRow key={l.key}>
              <TableCell sx={cellSx}>{l.direction === 'out' ? 'Consumed' : 'Given back'}</TableCell>
              <TableCell sx={cellSx}>{l.product_name}</TableCell>
              <TableCell sx={cellSx}>{typeof l.quantity === 'string' ? l.quantity : fmtQty(l.quantity)}</TableCell>
              <TableCell sx={cellSx}>{l.lots}</TableCell>
              <TableCell align="right" sx={cellSx}>{l.value}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {draft && (
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary', mt: 0.5 }}>
          Components given back at the cost the order consumed them at (without an order: their cost now). The product
          leaves at its cost now; the difference goes to Production Variances.
        </Typography>
      )}
      {!draft && (
        <>
          <Stack direction="row" spacing={3} sx={{ mb: 2, flexWrap: 'wrap' }}>
            {[['Consumed', money(data.consumed_value)], ['Given back', money(data.returned_value)],
              ['Variance', money(data.variance)], ['Work in Progress left', money(data.wip_balance)]].map(([label, value]) => (
              <Box key={label}>
                <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary' }}>{label}</Typography>
                <Typography sx={{ fontSize: 'var(--font-md)', fontWeight: 600 }}>{value}</Typography>
              </Box>
            ))}
          </Stack>
          {data.entries.length > 0 && (
            <Table size="small" sx={{ maxWidth: 760 }}>
              <TableHead>
                <TableRow>{['Entry', 'Date', 'Reference', 'Amount'].map((h) => (
                  <TableCell key={h} align={h === 'Amount' ? 'right' : 'left'} sx={headCellSx}>{h}</TableCell>))}</TableRow>
              </TableHead>
              <TableBody>
                {data.entries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell sx={cellSx}>
                      <Link component="button" underline="hover" sx={smallSx} onClick={() => navigate(['accounting', 'entries', String(e.id)])}>
                        {e.name || `Draft entry #${e.id}`}
                      </Link>
                    </TableCell>
                    <TableCell sx={cellSx}>{formatDate(e.date)}</TableCell>
                    <TableCell sx={cellSx}>{e.ref}</TableCell>
                    <TableCell align="right" sx={cellSx}>{money(e.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}
    </Box>
  );
}

function UnbuildActions({ record, setRecord }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  if (record.state !== 'draft') return <Chip size="small" color="success" label="Done" sx={{ fontSize: 'var(--font-sm)' }} />;
  const run = async () => {
    setBusy(true);
    try {
      const done = await unbuildService.validate(record.id);
      setRecord(done);
      notify.success(`${done.name}: unbuilt.`);
    } catch (err) {
      notify.error(errorText(err, 'The unbuild could not be done.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <Chip size="small" label="Draft" sx={{ fontSize: 'var(--font-sm)' }} />
      <Button size="small" variant="contained" sx={actionSx} disabled={busy} onClick={run}
        startIcon={busy ? <CircularProgress size={12} /> : null}>Unbuild</Button>
    </Stack>
  );
}

/** Manufacturing > Operations > Unbuild Orders. */
export function UnbuildOrders() {
  const companyDomain = useCompanyDomain();
  const server = { model: 'mrp_unbuild', domain: companyDomain,
    sortFields: { product_name: 'product_id', state_label: 'state', date_label: 'date_done' } };
  return (
    <SimpleScreen
      title="Unbuild Orders" breadcrumb="Unbuild Orders" section="Manufacturing" afterChange={() => {}} server={server}
      listConfig={{
        title: 'Unbuild Orders', registryModel: 'mrp_unbuild', primaryKey: 'id', createButtonText: 'New',
        subtitle: 'Take made products apart: their components come back to stock',
        columns: [
          { field: 'name', headerName: 'Reference', width: 130, sortable: true },
          { field: 'product_name', headerName: 'Product', flex: 1.4, sortable: true },
          { field: 'product_qty', headerName: 'Quantity', width: 100 },
          { field: 'production_name', headerName: 'Manufacturing Order', width: 180 },
          { field: 'date_label', headerName: 'Done', width: 150, sortable: true },
          { field: 'state_label', headerName: 'Status', width: 100, sortable: true },
        ],
      }}
      formConfig={(existing, record) => {
        const draft = !record?.id || record.state === 'draft';
        const fromOrder = Boolean(record?.production_id);
        return {
          title: 'Unbuild Orders', registryModel: 'mrp_unbuild', primaryKey: 'id',
          formFields: [
            ...(existing ? [{ name: 'name', label: 'Reference', type: 'text', readOnly: true, cols: 2 }] : []),
            { name: 'production_id', label: 'Manufacturing Order (done)', type: 'many2one', cols: 2, readOnly: !draft,
              relation: { model: 'mrp_production', domain: [['state', '=', 'done'], ...companyDomain] } },
            { name: 'product_id', label: 'Product (without an order)', type: 'many2one', cols: 2,
              readOnly: !draft || fromOrder, relation: { model: 'product', domain: [['product_type', '!=', 'service']] } },
            { name: 'bom_id', label: 'Bill of Materials (empty: the product\'s)', type: 'many2one', cols: 2,
              readOnly: !draft || fromOrder, relation: { model: 'mrp_bom', domain: [['type', '!=', 'phantom'], ...companyDomain] },
              depends_on: { field: 'product_id', filter_field: 'product_id' } },
            { name: 'product_qty', label: 'Quantity', type: 'number', required: true, cols: 4, readOnly: !draft },
            { name: 'product_uom_id', label: 'Unit (empty: the product\'s)', type: 'many2one', relation: { model: 'uom' },
              cols: 4, readOnly: !draft },
            { name: 'lot_id', label: 'Lot / Serial Number', type: 'many2one', relation: { model: 'stock_lot' }, cols: 2,
              readOnly: !draft, depends_on: { field: 'product_id', filter_field: 'product_id' } },
            { name: 'location_id', label: 'Take the product from (empty: Stock)', type: 'many2one', cols: 2, readOnly: !draft,
              relation: { model: 'location', domain: [['usage', '=', 'internal'], ...companyDomain] } },
            { name: 'location_dest_id', label: 'Put the components in (empty: Stock)', type: 'many2one', cols: 2,
              readOnly: !draft, relation: { model: 'location', domain: [['usage', '=', 'internal'], ...companyDomain] } },
            ...(record?.state === 'done' ? [{ name: 'date_label', label: 'Done on', type: 'text', readOnly: true, cols: 4 }] : []),
            { name: 'note', label: 'Notes', type: 'textarea', rows: 2, cols: 1 },
          ],
        };
      }}
      decorate={(u) => ({
        ...u,
        product_qty: String(Number(u.product_qty)),
        product_name: u.product_id__display || u.product_name || '',
        production_name: u.production_id__display || u.production_name || '',
        state_label: u.state === 'done' ? 'Done' : 'Draft',
        date_label: formatDateTime(u.date_done, ''),
      })}
      fetchRecord={unbuildService.getById}
      toPayload={(form, existing) => unbuildPayload(form, existing)}
      create={unbuildService.create}
      update={unbuildService.update}
      remove={unbuildService.delete}
      formExtras={({ record, setRecord }) => ({
        actions: <UnbuildActions record={record} setRecord={setRecord} />,
        panel: <UnbuildPanel record={record} />,
      })}
    />
  );
}

/** Link to an order's unbuild orders (Manufacturing > Unbuild Orders). */
export function goToUnbuild(unbuild) {
  navigate(['manufacturing', 'unbuild', String(unbuild.id)]);
}
