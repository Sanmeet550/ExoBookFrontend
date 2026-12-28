import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Grid,
  IconButton, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import {
  AddOutlined, CheckCircleOutline, DeleteOutline, PlaylistAddCheckOutlined, UndoOutlined, CancelOutlined,
  LockOpenOutlined, TaskAltOutlined, QrCode2Outlined, OpenInNewOutlined, LocalShippingOutlined, FactCheckOutlined,
} from '@mui/icons-material';
import { FormView, Many2oneField } from '../common';
import SmartButton from '../common/SmartButton';
import { useAuth } from '../../context/AuthContext';
import { useNotify } from '../../context/NotificationContext';
import { pickingService } from '../../services/resources/stockService';
import { landedCostService } from '../../services/resources/valuationService';
import { qualityCheckService } from '../../services/resources/qualityService';
import { formatDateTime } from '../../utils/dateTime';
import { openLandedCosts, openPurchaseOrder, openQualityChecks, openSaleOrder } from '../../navigation/recordLinks';
import {
  MOVE_STATES, PICKING_CODES, PICKING_STATES, StateBar, actionSx, cellSx, clearStockLookups, errorText, fmtQty, headCellSx, isPositive,
  searchRecords, stockDomains, sumQty,
} from './stockShared';

/**
 * Inventory > Transfers: one receipt, delivery or internal transfer (backend: api/stock.py /stock/picking/*,
 * services/stock/engine.py). INVENTORY_WORKFLOW.md "Transfers".
 *
 *   Draft      everything is editable; Mark as To Do confirms (and reserves, per the operation type)
 *   Waiting /  Check Availability reserves stock; the Done column (or Lots / Serials for tracked products)
 *   Ready      records what was really moved; Validate moves the stock (a backorder may be asked for)
 *   Done       frozen: Return creates the reverse transfer
 *
 * Tracked products (lot / serial): the Lot / Serial Numbers column shows what is entered and opens the entry
 * dialog; validating a receipt that still misses numbers opens it instead of failing. The source document links
 * back to its purchase / sales order.
 */
const OPEN = ['confirmed', 'waiting', 'assigned'];
const STEPS = ['draft', 'confirmed', 'assigned', 'done'];

const asUtc = (value) => (value && !/[zZ]|[+-]\d\d:\d\d$/.test(value) ? `${value}Z` : value);
const toLocalInput = (value) => {
  if (!value) return '';
  const date = new Date(asUtc(value));
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

const emptyForm = {
  picking_type_id: '', partner_id: '', location_id: '', location_dest_id: '', scheduled_date: '', origin: '', note: '',
  moves: [],
};

const formOf = (record) => (record ? {
  picking_type_id: record.picking_type_id || '',
  partner_id: record.partner_id || '',
  location_id: record.location_id || '',
  location_dest_id: record.location_dest_id || '',
  scheduled_date: toLocalInput(record.scheduled_date),
  origin: record.origin || '',
  note: record.note || '',
  moves: (record.move_ids || []).map((m) => ({
    id: m.id, product_id: m.product_id, product_uom_qty: fmtQty(m.product_uom_qty).replace(/,/g, ''),
    product_uom_id: m.product_uom_id,
  })),
} : { ...emptyForm, moves: [] });

/** "SN0009" + 1 -> "SN0010"; a name without trailing digits gets "-1", "-2"... (Odoo's serial generation). */
export const nextSerials = (first, count) => {
  const text = String(first || '').trim();
  const match = text.match(/^(.*?)(\d+)$/);
  const prefix = match ? match[1] : `${text}${text ? '-' : ''}`;
  const start = match ? Number(match[2]) : 1;
  const width = match ? match[2].length : 0;
  return Array.from({ length: count }, (_, i) => `${prefix}${String(start + i).padStart(width, '0')}`);
};

/** A tracked move still needs numbers: a line without one, or (receipts) nothing entered yet. */
export const needsLots = (move, product, incoming) => {
  if (!product || !product.tracking || product.tracking === 'none' || !move || move.state === 'cancel') return false;
  const lines = (move.move_line_ids || []).filter((l) => l.state !== 'cancel' && l.state !== 'done');
  if (lines.some((l) => !l.lot_id && !l.lot_name)) return true;
  return incoming && lines.length === 0 && isPositive(move.product_qty);
};

/**
 * Lots / serial numbers of one move, as in Odoo's Detailed Operations.
 *   Receipts    type each number (an existing lot of the product is reused, a new one is created at
 *               validation); serial numbers can be generated from a first number or pasted, one per line.
 *   Deliveries  pick the lots / serial numbers taken from stock.
 */
function LotLinesDialog({ open, move, product, lookups, incoming, onClose, onApply }) {
  const [rows, setRows] = useState([]);
  const [first, setFirst] = useState('');
  const [count, setCount] = useState('');
  const [pasted, setPasted] = useState('');
  const serial = product?.tracking === 'serial';
  const demand = move ? sumQty([move.product_qty || '0']) : '0';
  const demandUnits = Math.max(0, Math.floor(Number(demand)));
  // Receipts: the typed numbers that are existing lots of the product (looked up on the server as they are typed)
  const [lotNames, setLotNames] = useState(() => new Map()); // lower-case name -> lot id
  const blank = () => ({ lot_id: '', lot_name: '', quantity: serial ? '1' : '' });

  useEffect(() => {
    if (!open || !move) return;
    const lines = (move.move_line_ids || []).filter((l) => l.state !== 'cancel');
    const named = lines.filter((l) => l.lot_id || l.lot_name);
    setRows(named.length
      ? named.map((l) => ({
        lot_id: l.lot_id || '', lot_name: l.lot_name || (incoming && l.lot_id ? lookups.name.lot(l.lot_id) : ''),
        quantity: fmtQty(l.quantity).replace(/,/g, ''),
      }))
      // Nothing yet: one line for the whole demand (lots); serial numbers start from the generator.
      : (serial && incoming ? [] : [{ ...blank(), quantity: serial ? '1' : fmtQty(demand).replace(/,/g, '') }]));
    setLotNames(new Map());
    setFirst('');
    setCount(demandUnits ? String(demandUnits) : '');
    setPasted('');
  }, [open, move]); // eslint-disable-line react-hooks/exhaustive-deps

  const typedNames = incoming && open && move
    ? [...new Set(rows.map((r) => r.lot_name.trim()).filter(Boolean))].sort().join('\n') : '';
  useEffect(() => {
    if (!typedNames) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      searchRecords('stock_lot', [['product_id', '=', Number(move.product_id)], ['name', 'in', typedNames.split('\n')]], { fields: ['id', 'name'] })
        .then((found) => alive && setLotNames(new Map(found.map((l) => [String(l.name).toLowerCase(), l.id]))))
        .catch(() => {});
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [typedNames, move?.product_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (index, key, value) => setRows((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  const keyOf = (row) => (row.lot_id ? `id:${row.lot_id}` : `name:${row.lot_name.trim().toLowerCase()}`);
  const filled = rows.filter((r) => r.lot_id || r.lot_name.trim());
  const counts = filled.reduce((acc, r) => acc.set(keyOf(r), (acc.get(keyOf(r)) || 0) + 1), new Map());
  const duplicates = serial ? filled.filter((r) => counts.get(keyOf(r)) > 1).map(keyOf) : [];
  const total = sumQty(filled.map((r) => r.quantity || '0'));
  const missingName = rows.some((r) => isPositive(r.quantity) && !r.lot_id && !r.lot_name.trim());
  const over = Number(total) > Number(demand);

  const addNames = (names) => {
    const clean = names.map((n) => n.trim()).filter(Boolean);
    if (!clean.length) return;
    setRows((prev) => [...prev.filter((r) => r.lot_id || r.lot_name.trim()),
      ...clean.map((name) => ({ lot_id: '', lot_name: name, quantity: serial ? '1' : '' }))]);
  };

  const apply = () => onApply(filled.filter((r) => isPositive(r.quantity)).map((r) => {
    const existing = !r.lot_id && lotNames.get(r.lot_name.trim().toLowerCase());
    const lotId = r.lot_id || existing;
    return { quantity: r.quantity, ...(lotId ? { lot_id: Number(lotId) } : { lot_name: r.lot_name.trim() }) };
  }));

  const small = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>
        {serial ? 'Serial Numbers' : 'Lot Numbers'}: {lookups.name.product(move?.product_id)}
      </DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ fontSize: 'var(--font-base)', mb: 2 }}>
          {incoming
            ? (serial
              ? 'Enter one serial number per unit received. Generate them from the first number, paste a list, or type them.'
              : 'Enter the lot number(s) received and the quantity of each. A new number creates the lot when the receipt is validated.')
            : `Choose the ${serial ? 'serial numbers' : 'lots'} taken from stock.`}
          {' '}Demand: <strong>{fmtQty(demand)} {lookups.name.uom(product?.uom_id)}</strong>.
        </DialogContentText>

        {incoming && serial && (
          <Box sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5, p: 2, mb: 2, bgcolor: 'var(--bg-app)' }}>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
              <TextField label="First serial number" size="small" value={first} placeholder="e.g. SN0001"
                onChange={(e) => setFirst(e.target.value)} sx={{ flex: 1, minWidth: 160 }} {...small} />
              <TextField label="Number of serials" size="small" value={count} sx={{ width: 140 }}
                onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} {...small} />
              <Button size="small" variant="outlined" sx={actionSx} disabled={!first.trim() || !Number(count)}
                onClick={() => addNames(nextSerials(first, Math.min(Number(count), 10000)))}>
                Generate
              </Button>
            </Box>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', mt: 1.5 }}>
              <TextField label="Or paste serial numbers (one per line)" size="small" multiline minRows={2} maxRows={6}
                value={pasted} onChange={(e) => setPasted(e.target.value)} sx={{ flex: 1 }} {...small} />
              <Button size="small" variant="outlined" sx={actionSx} disabled={!pasted.trim()}
                onClick={() => { addNames(pasted.split(/[\n,;\t]+/)); setPasted(''); }}>
                Add
              </Button>
            </Box>
          </Box>
        )}

        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={headCellSx}>{serial ? 'Serial Number' : 'Lot Number'}</TableCell>
              <TableCell sx={{ ...headCellSx, width: 110 }} align="right">Quantity</TableCell>
              <TableCell sx={{ width: 40 }} />
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} align="center" sx={{ ...cellSx, py: 2, color: 'var(--text-muted)' }}>
                  No {serial ? 'serial numbers' : 'lots'} yet.
                </TableCell>
              </TableRow>
            )}
            {rows.map((row, index) => {
              const duplicate = duplicates.includes(keyOf(row));
              const known = incoming && !row.lot_id && row.lot_name.trim() && lotNames.has(row.lot_name.trim().toLowerCase());
              return (
                <TableRow key={index}>
                  <TableCell sx={cellSx}>
                    {incoming ? (
                      <TextField variant="standard" fullWidth value={row.lot_name} autoFocus={index === rows.length - 1 && !row.lot_name}
                        placeholder={serial ? 'Serial number' : 'Lot number'} error={duplicate}
                        helperText={duplicate ? 'Used twice' : (known ? 'Existing lot: added to it' : '')}
                        onChange={(e) => setRows((prev) => prev.map((r, i) => (i === index ? { ...r, lot_id: '', lot_name: e.target.value } : r)))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setRows((prev) => [...prev, blank()]); } }}
                        InputProps={{ sx: { fontSize: 'var(--font-base)' } }} FormHelperTextProps={{ sx: { fontSize: 'var(--font-xs)', m: 0 } }} />
                    ) : (
                      <Many2oneField inline model="stock_lot" domain={stockDomains.lotsOf(move?.product_id)} value={row.lot_id}
                        selectedLabel={lookups.name.lot(row.lot_id) || undefined}
                        onChange={(id) => update(index, 'lot_id', id)} />
                    )}
                  </TableCell>
                  <TableCell sx={cellSx} align="right">
                    <TextField variant="standard" value={row.quantity} disabled={serial}
                      onChange={(e) => update(index, 'quantity', e.target.value)}
                      inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                  </TableCell>
                  <TableCell sx={cellSx}>
                    <IconButton size="small" onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}>
                      <DeleteOutline sx={{ fontSize: 18 }} />
                    </IconButton>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1, gap: 1, flexWrap: 'wrap' }}>
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Button size="small" sx={actionSx} startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
              onClick={() => setRows((prev) => [...prev, blank()])}>
              Add a line
            </Button>
            {rows.length > 0 && (
              <Button size="small" sx={actionSx} color="inherit" onClick={() => setRows([])}>Clear all</Button>
            )}
          </Box>
          <Typography sx={{ fontSize: 'var(--font-base)', color: over ? 'var(--warning-text)' : 'var(--text-body)' }}>
            {serial ? `${filled.length} serial number(s)` : 'Total'}: <strong>{fmtQty(total)}</strong> / {fmtQty(demand)}
            {over ? ' (more than the demand)' : ''}
          </Typography>
        </Box>
        {(duplicates.length > 0 || missingName) && (
          <Alert severity="warning" sx={{ mt: 1, fontSize: 'var(--font-sm)' }}>
            {duplicates.length > 0 ? 'A serial number is unique: remove the numbers used twice. ' : ''}
            {missingName ? `Every line with a quantity needs a ${serial ? 'serial' : 'lot'} number.` : ''}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button size="small" sx={actionSx} onClick={onClose}>Discard</Button>
        <Button size="small" variant="contained" sx={actionSx} disabled={duplicates.length > 0 || missingName} onClick={apply}>
          Confirm
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Return of a done transfer: how much of each move goes back. */
function ReturnDialog({ open, picking, lookups, onClose, onCreated }) {
  const notify = useNotify();
  const [rows, setRows] = useState([]);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !picking) return;
    setReason('');
    setLoading(true);
    pickingService.returnable(picking.id)
      .then((lines) => setRows((lines || []).map((l) => ({ ...l, quantity: fmtQty(l.returnable).replace(/,/g, '') }))))
      .catch((err) => notify.error(errorText(err, 'Could not load what can be returned.')))
      .finally(() => setLoading(false));
  }, [open, picking]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    setSaving(true);
    try {
      const lines = rows.filter((r) => isPositive(r.quantity)).map((r) => ({ move_id: r.move_id, quantity: r.quantity }));
      if (!lines.length) {
        notify.error('Enter a quantity to return.');
        return;
      }
      const created = await pickingService.createReturn(picking.id, { lines, reason: reason.trim() || null });
      notify.success(`Return ${created.name} created.`);
      onCreated(created);
    } catch (err) {
      notify.error(errorText(err, 'The return could not be created.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>Return of {picking?.name}</DialogTitle>
      <DialogContent>
        {loading ? <CircularProgress size={20} /> : (
          <>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={headCellSx}>Product</TableCell>
                  <TableCell sx={headCellSx} align="right">Done</TableCell>
                  <TableCell sx={headCellSx} align="right">Returnable</TableCell>
                  <TableCell sx={{ ...headCellSx, width: 110 }} align="right">To Return</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow><TableCell colSpan={4} sx={cellSx}>Nothing left to return.</TableCell></TableRow>
                )}
                {rows.map((row, index) => (
                  <TableRow key={row.move_id}>
                    <TableCell sx={cellSx}>{lookups.name.product(row.product_id)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(row.quantity_done)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(row.returnable)}</TableCell>
                    <TableCell sx={cellSx} align="right">
                      <TextField variant="standard" value={row.quantity}
                        onChange={(e) => setRows((prev) => prev.map((r, i) => (i === index ? { ...r, quantity: e.target.value } : r)))}
                        inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TextField label="Reason" fullWidth size="small" sx={{ mt: 2 }} value={reason} onChange={(e) => setReason(e.target.value)}
              InputProps={{ sx: { fontSize: 'var(--font-base)' } }} InputLabelProps={{ sx: { fontSize: 'var(--font-sm)' } }} />
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button size="small" sx={actionSx} onClick={onClose}>Discard</Button>
        <Button size="small" variant="contained" sx={actionSx} disabled={saving || loading || rows.length === 0} onClick={submit}>
          {saving ? <CircularProgress size={14} /> : 'Create Return'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function TransferForm({
  record, lookups, records = [], onNavigateRecord, onNew, onBack, onSaved, onOpenPicking, onDeleted, onLookupsChanged,
  operation = null, parentLabel = 'Transfers', newLabel = 'New Transfer', breadcrumbs = [],
}) {
  const notify = useNotify();
  const { can, isInstalled } = useAuth();
  const [form, setForm] = useState(() => formOf(record));
  const [done, setDone] = useState({}); // move id -> done quantity typed (move unit)
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [backorderAsk, setBackorderAsk] = useState(false);
  const [lotMove, setLotMove] = useState(null);
  const [returnOpen, setReturnOpen] = useState(false);

  useEffect(() => {
    setForm(formOf(record));
    setDone({});
    setDirty(false);
    setError(null);
  }, [record]);

  const isNew = !record?.id;
  const state = record?.state || 'draft';
  const isDraft = state === 'draft';
  const isOpen = OPEN.includes(state);
  const isFinished = state === 'done' || state === 'cancel';
  const pickingType = lookups.byId.pickingTypes.get(Number(form.picking_type_id));
  const code = record?.picking_type_code || pickingType?.code;
  const canWrite = can('stock_picking', isNew ? 'create' : 'write');
  const canValidate = can('stock_picking', 'validate');
  const canCancel = can('stock_picking', 'cancel');
  // Opened from Receipts / Deliveries / Internal Transfers: a new transfer is of that Operation Type.
  const typeDomain = stockDomains.pickingTypes(operation && !record?.id ? operation : null);
  useEffect(() => {
    if (record?.id || !operation || form.picking_type_id) return undefined;
    let alive = true;
    searchRecords('stock_picking_type', stockDomains.pickingTypes(operation), {
      fields: ['id', 'default_location_src_id', 'default_location_dest_id'], order: 'sequence asc', limit: 1,
    }).then(([type]) => {
      if (!alive || !type) return;
      setForm((prev) => (prev.picking_type_id ? prev : { ...prev, picking_type_id: type.id,
        location_id: type.default_location_src_id || '', location_dest_id: type.default_location_dest_id || '' }));
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, [record, operation, form.picking_type_id]);
  const movesById = useMemo(() => new Map((record?.move_ids || []).map((m) => [m.id, m])), [record]);

  const change = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    if (key === 'picking_type_id' && value) {
      // the type's default locations (the type picked in the dropdown is loaded by id)
      lookups.load('pickingTypes', [value]).then((types) => {
        const type = types.get(Number(value));
        if (!type) return;
        setForm((prev) => (String(prev.picking_type_id) !== String(value) ? prev : {
          ...prev, location_id: type.default_location_src_id || '', location_dest_id: type.default_location_dest_id || '',
        }));
      });
    }
  };
  const changeMove = (index, key, value) => {
    setForm((prev) => ({
      ...prev,
      moves: prev.moves.map((m, i) => {
        if (i !== index) return m;
        const next = { ...m, [key]: value };
        if (key === 'product_id') next.product_uom_id = lookups.byId.products.get(value)?.uom_id || '';
        return next;
      }),
    }));
    setDirty(true);
    if (key === 'product_id' && value) {
      // the product's unit, once the product picked is loaded
      lookups.load('products', [value]).then((products) => {
        const uomId = products.get(Number(value))?.uom_id;
        if (!uomId) return;
        setForm((prev) => ({
          ...prev,
          moves: prev.moves.map((m, i) => (i === index && String(m.product_id) === String(value) && !m.product_uom_id
            ? { ...m, product_uom_id: uomId } : m)),
        }));
      });
    }
  };

  const payload = () => {
    const header = {
      partner_id: form.partner_id ? Number(form.partner_id) : null,
      scheduled_date: fromLocalInput(form.scheduled_date),
      origin: form.origin.trim() || null,
      note: form.note.trim() || null,
    };
    if (!isDraft) return header;
    return {
      ...header,
      location_id: form.location_id ? Number(form.location_id) : null,
      location_dest_id: form.location_dest_id ? Number(form.location_dest_id) : null,
      move_ids: form.moves.filter((m) => m.product_id).map((m) => ({
        ...(m.id ? { id: m.id } : {}),
        product_id: Number(m.product_id),
        product_uom_qty: m.product_uom_qty || '0',
        product_uom_id: m.product_uom_id ? Number(m.product_uom_id) : null,
      })),
    };
  };

  /** Saves the form (and typed done quantities); returns the saved transfer. */
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let saved;
      if (isNew) {
        if (!form.picking_type_id) throw new Error('Choose an operation type.');
        const body = payload();
        if (!body.scheduled_date) delete body.scheduled_date;
        saved = await pickingService.create({ ...body, picking_type_id: Number(form.picking_type_id) });
      } else if (dirty) {
        saved = await pickingService.update(record.id, payload());
      } else {
        saved = record;
      }
      const typed = Object.entries(done).map(([moveId, quantity]) => ({ move_id: Number(moveId), quantity: quantity || '0' }));
      if (typed.length) saved = await pickingService.setQuantities(saved.id, typed);
      setDone({});
      setDirty(false);
      onSaved(saved, isNew);
      return saved;
    } catch (err) {
      setError(errorText(err, 'The transfer could not be saved.'));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const run = async (name, action, message) => {
    setBusy(name);
    setError(null);
    try {
      const current = dirty || Object.keys(done).length ? await save() : record;
      const result = await action(current);
      if (result) onSaved(result, false);
      if (message) notify.success(message);
    } catch (err) {
      if (err?.fieldErrors?.backorder) setBackorderAsk(true);
      else if (err?.message) setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const incoming = code === 'incoming';
  // Landed costs of a validated receipt (Inventory > Operations > Landed Costs), cancelled ones left out.
  const [landedIds, setLandedIds] = useState([]);
  const landedReceipt = incoming && state === 'done' && can('stock_landed_cost', 'read') ? record?.id : null;
  useEffect(() => {
    setLandedIds([]);
    if (!landedReceipt) return undefined;
    let alive = true;
    landedCostService.getAll({ picking_id: landedReceipt, limit: 200 })
      .then((rows) => { if (alive) setLandedIds((Array.isArray(rows) ? rows : []).filter((r) => r.state !== 'cancel').map((r) => r.id)); })
      .catch(() => {});
    return () => { alive = false; };
  }, [landedReceipt]);
  // Quality checks of a receipt (Quality > Quality Checks): to do ones block Validate.
  const [qualityChecks, setQualityChecks] = useState([]);
  const qualityReceipt = incoming && record?.id && isInstalled('quality') && can('quality_check', 'read') ? record.id : null;
  useEffect(() => {
    setQualityChecks([]);
    if (!qualityReceipt) return undefined;
    let alive = true;
    qualityCheckService.list({ picking_id: qualityReceipt })
      .then((rows) => { if (alive) setQualityChecks(Array.isArray(rows) ? rows : []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [qualityReceipt, state]);
  const qualityToDo = qualityChecks.filter((c) => c.blocking).length;
  const productOf = (move) => lookups.byId.products.get(Number(move.product_id));
  const missingLots = isOpen ? (record?.move_ids || [])
    .filter((m) => !['draft', 'done', 'cancel'].includes(m.state) && needsLots(m, productOf(m), incoming)) : [];

  const validate = (backorder) => {
    // Odoo asks for the numbers before validating: open the first move that misses them.
    if (missingLots.length && !dirty && !Object.keys(done).length) {
      setError(`Enter the lot / serial numbers of ${lookups.name.product(missingLots[0].product_id)} before validating.`);
      setLotMove(missingLots[0]);
      return undefined;
    }
    return validateNow(backorder);
  };

  const validateNow = (backorder) => run('validate', async (current) => {
    const body = backorder === undefined ? {} : { backorder };
    const result = await pickingService.validate(current.id, body);
    clearStockLookups(['lots']);
    onLookupsChanged?.();
    return result;
  }, 'Transfer validated.');

  const remove = async () => {
    if (!window.confirm(`Delete ${record.name}?`)) return;
    try {
      await pickingService.delete(record.id);
      notify.success('Transfer deleted.');
      onDeleted?.(record.id);
    } catch (err) {
      setError(errorText(err, 'The transfer could not be deleted.'));
    }
  };

  const applyLots = async (lines) => {
    const move = lotMove;
    setLotMove(null);
    await run('lots', () => pickingService.setQuantities(record.id, [{ move_id: move.id, lines }]));
    clearStockLookups(['lots']); // new lot / serial numbers
    onLookupsChanged?.();
  };

  const spinner = (name) => (busy === name ? <CircularProgress size={12} /> : null);
  const anyReserved = (record?.move_ids || []).some((m) => isPositive(m.reserved_qty));
  const buttons = !isNew && (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
      {isDraft && canWrite && (
        <Button size="small" variant="contained" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('confirm') || <PlaylistAddCheckOutlined sx={{ fontSize: 18 }} />}
          onClick={() => run('confirm', (current) => pickingService.confirm(current.id), 'Transfer confirmed.')}>
          Mark as To Do
        </Button>
      )}
      {isOpen && canValidate && (
        <Button size="small" variant="contained" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('validate') || <TaskAltOutlined sx={{ fontSize: 18 }} />} onClick={() => validate()}>
          Validate
        </Button>
      )}
      {isOpen && state !== 'assigned' && canWrite && (
        <Button size="small" variant="outlined" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('assign') || <CheckCircleOutline sx={{ fontSize: 18 }} />}
          onClick={() => run('assign', (current) => pickingService.assign(current.id), 'Availability checked.')}>
          Check Availability
        </Button>
      )}
      {isOpen && anyReserved && canWrite && (
        <Button size="small" variant="outlined" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('unreserve') || <LockOpenOutlined sx={{ fontSize: 18 }} />}
          onClick={() => run('unreserve', (current) => pickingService.unreserve(current.id), 'Reservation released.')}>
          Unreserve
        </Button>
      )}
      {state === 'done' && code !== 'internal' && can('stock_picking', 'create') && (
        <Button size="small" variant="outlined" sx={actionSx} disabled={Boolean(busy)}
          startIcon={<UndoOutlined sx={{ fontSize: 18 }} />} onClick={() => setReturnOpen(true)}>
          Return
        </Button>
      )}
      {!isFinished && canCancel && (
        <Button size="small" variant="outlined" color="inherit" sx={actionSx} disabled={Boolean(busy)}
          startIcon={spinner('cancel') || <CancelOutlined sx={{ fontSize: 18 }} />}
          onClick={() => window.confirm('Cancel this transfer? Its reservations are released.')
            && run('cancel', (current) => pickingService.cancel(current.id), 'Transfer cancelled.')}>
          Cancel
        </Button>
      )}
      {(isDraft || state === 'cancel') && can('stock_picking', 'delete') && !record.sales_order_id && !record.purchase_order_id && (
        <Button size="small" variant="text" color="error" sx={actionSx} onClick={remove}
          startIcon={<DeleteOutline sx={{ fontSize: 18 }} />}>
          Delete
        </Button>
      )}
      <StateBar steps={STEPS} labels={PICKING_STATES} state={state} />
    </Box>
  );

  const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };
  const headerLocked = !isDraft || !canWrite;
  const related = [
    record?.backorder_id && { label: 'Backorder of', id: record.backorder_id },
    record?.return_of_picking_id && { label: 'Return of', id: record.return_of_picking_id },
  ].filter(Boolean);
  const order = record?.purchase_order_id
    ? { label: 'Purchase Order', open: () => openPurchaseOrder(record.purchase_order_id) }
    : record?.sales_order_id ? { label: 'Sales Order', open: () => openSaleOrder(record.sales_order_id) } : null;
  const openOrder = () => {
    if ((dirty || Object.keys(done).length) && !window.confirm('Leave the transfer without saving your changes?')) return;
    order.open();
  };
  const trackedShown = form.moves.some((line) => {
    const product = lookups.byId.products.get(Number(line.product_id));
    return product && product.tracking && product.tracking !== 'none';
  });
  const lotNamesOf = (move) => (move?.move_line_ids || []).filter((l) => l.state !== 'cancel' && (l.lot_id || l.lot_name))
    .map((l) => l.lot_name || lookups.name.lot(l.lot_id));

  return (
    <FormView
      parentLabel={parentLabel}
      onBack={onBack}
      breadcrumbs={breadcrumbs}
      recordName={isNew ? newLabel : record.name}
      onNew={onNew}
      records={records}
      currentIndex={isNew ? -1 : records.findIndex((r) => r.id === record.id)}
      onNavigateRecord={onNavigateRecord}
      isDirty={dirty || Object.keys(done).length > 0}
      saving={saving}
      disabled={!canWrite || isFinished}
      onSave={() => save().catch(() => {})}
      onDiscard={() => { setForm(formOf(record)); setDone({}); setDirty(false); }}
      error={error}
      extraRightSlot={buttons}
      statSlot={landedIds.length > 0 || qualityChecks.length > 0 ? (
        <>
          {qualityChecks.length > 0 && (
            <SmartButton icon={<FactCheckOutlined sx={{ fontSize: 20 }} color={qualityToDo ? 'warning' : 'inherit'} />}
              count={qualityToDo || qualityChecks.length}
              label={qualityToDo ? ['Check to do', 'Checks to do'] : ['Quality Check', 'Quality Checks']}
              onClick={() => openQualityChecks({ picking_id: record.id, label: `Receipt ${record.name}` },
                qualityChecks.length === 1 ? qualityChecks[0].id : null)} />
          )}
          {landedIds.length > 0 && (
            <SmartButton icon={<LocalShippingOutlined sx={{ fontSize: 20 }} />} count={landedIds.length} label={['Landed Cost', 'Landed Costs']}
              onClick={() => openLandedCosts({ ids: landedIds, label: `Receipt ${record.name}` }, landedIds.length === 1 ? landedIds[0] : null)} />
          )}
        </>
      ) : null}
      record={isNew ? null : record}
      model="stock_picking"
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12} md={4}>
          <Many2oneField label="Operation Type" required model="stock_picking_type" domain={typeDomain} value={form.picking_type_id}
            selectedLabel={lookups.name.pickingType(form.picking_type_id) || undefined}
            disabled={!isNew} onChange={(id) => change('picking_type_id', id)} />
        </Grid>
        <Grid item xs={12} md={4}>
          <Many2oneField label={code === 'incoming' ? 'Receive From' : code === 'outgoing' ? 'Deliver To' : 'Contact'}
            model="partner" value={form.partner_id} disabled={isFinished || !canWrite}
            onChange={(id) => change('partner_id', id)} />
        </Grid>
        <Grid item xs={12} md={4}>
          <TextField label="Scheduled Date" type="datetime-local" size="small" fullWidth value={form.scheduled_date}
            disabled={isFinished || !canWrite} onChange={(e) => change('scheduled_date', e.target.value)} {...fieldSx} />
        </Grid>
        <Grid item xs={12} md={4}>
          <Many2oneField label="Source Location" model="location" domain={stockDomains.locations} value={form.location_id}
            selectedLabel={lookups.name.location(form.location_id) || undefined}
            disabled={headerLocked} onChange={(id) => change('location_id', id)} />
        </Grid>
        <Grid item xs={12} md={4}>
          <Many2oneField label="Destination Location" model="location" domain={stockDomains.locations} value={form.location_dest_id}
            selectedLabel={lookups.name.location(form.location_dest_id) || undefined}
            disabled={headerLocked} onChange={(id) => change('location_dest_id', id)} />
        </Grid>
        <Grid item xs={12} md={4}>
          <TextField label="Source Document" size="small" fullWidth value={form.origin}
            disabled={isFinished || !canWrite || Boolean(order)}
            onChange={(e) => change('origin', e.target.value)} {...fieldSx}
            InputProps={{
              ...fieldSx.InputProps,
              endAdornment: order ? (
                <Tooltip title={`Open the ${order.label.toLowerCase()}`}>
                  <IconButton size="small" onClick={openOrder}><OpenInNewOutlined sx={{ fontSize: 18 }} /></IconButton>
                </Tooltip>
              ) : null,
            }} />
        </Grid>
        {!isNew && (
          <Grid item xs={12}>
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>
              {PICKING_CODES[code] || ''}
              {order && (
                <span>
                  {'  ·  '}{order.label}{' '}
                  <Button size="small" sx={{ ...actionSx, height: 24, minWidth: 0, p: 0.25 }} onClick={openOrder}>
                    {record.origin || 'Open'}
                  </Button>
                </span>
              )}
              {record.date_done ? `  ·  Done on ${formatDateTime(record.date_done)}` : ''}
              {record.accounting_date ? `  ·  Accounting date ${record.accounting_date}` : ''}
              {related.map((r) => (
                <span key={r.label}>
                  {'  ·  '}{r.label}{' '}
                  <Button size="small" sx={{ ...actionSx, height: 24, minWidth: 0, p: 0.25 }} onClick={() => onOpenPicking(r.id)}>
                    {records.find((p) => p.id === r.id)?.name || lookups.name.picking(r.id) || `#${r.id}`}
                  </Button>
                </span>
              ))}
            </Typography>
          </Grid>
        )}
      </Grid>

      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--text-primary)', mt: 2.5, mb: 1 }}>Operations</Typography>
      <TableContainer sx={{ border: '1px solid var(--border-color)', borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
            <TableRow>
              <TableCell sx={{ ...headCellSx, minWidth: 220 }}>Product</TableCell>
              <TableCell sx={{ ...headCellSx, width: 110 }} align="right">Demand</TableCell>
              <TableCell sx={{ ...headCellSx, width: 120 }}>Unit</TableCell>
              {!isNew && !isDraft && <TableCell sx={{ ...headCellSx, width: 120 }} align="right">Reserved</TableCell>}
              {!isNew && !isDraft && <TableCell sx={{ ...headCellSx, width: 120 }} align="right">Done</TableCell>}
              {!isNew && !isDraft && trackedShown && <TableCell sx={{ ...headCellSx, minWidth: 200 }}>Lot / Serial Numbers</TableCell>}
              {!isNew && !isDraft && <TableCell sx={{ ...headCellSx, width: 130 }}>Status</TableCell>}
              <TableCell sx={{ width: 50 }} />
            </TableRow>
          </TableHead>
          <TableBody>
            {form.moves.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ ...cellSx, py: 3, color: 'var(--text-muted)' }}>No products yet.</TableCell>
              </TableRow>
            )}
            {form.moves.map((line, index) => {
              const move = movesById.get(line.id);
              const product = lookups.byId.products.get(Number(line.product_id));
              const tracked = product && product.tracking && product.tracking !== 'none';
              const productUom = lookups.name.uom(product?.uom_id);
              const editable = isDraft && canWrite;
              const doneValue = done[line.id] ?? (move && isPositive(move.quantity) ? fmtQty(move.quantity).replace(/,/g, '') : '');
              return (
                <TableRow key={line.id || `new-${index}`} hover>
                  <TableCell sx={cellSx}>
                    {editable ? (
                      <Many2oneField inline model="product" domain={stockDomains.products} value={line.product_id}
                        selectedLabel={lookups.name.product(line.product_id) || undefined}
                        onChange={(id) => changeMove(index, 'product_id', id)} />
                    ) : lookups.name.product(line.product_id)}
                    {tracked && (
                      <Chip size="small" label={product.tracking === 'serial' ? 'By serial number' : 'By lot'}
                        sx={{ ml: 0.75, height: 22, fontSize: 'var(--font-xs)', bgcolor: 'var(--color-primary-soft)', color: '#3730A3' }} />
                    )}
                  </TableCell>
                  <TableCell sx={cellSx} align="right">
                    {editable ? (
                      <TextField variant="standard" value={line.product_uom_qty}
                        onChange={(e) => changeMove(index, 'product_uom_qty', e.target.value)}
                        inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                    ) : fmtQty(move?.product_uom_qty ?? line.product_uom_qty)}
                  </TableCell>
                  <TableCell sx={cellSx}>
                    {editable ? (
                      <Many2oneField inline model="uom" value={line.product_uom_id}
                        selectedLabel={lookups.name.uom(line.product_uom_id) || undefined}
                        onChange={(id) => changeMove(index, 'product_uom_id', id)} />
                    ) : lookups.name.uom(line.product_uom_id)}
                  </TableCell>
                  {!isNew && !isDraft && (
                    <TableCell sx={cellSx} align="right">
                      {move && isPositive(move.reserved_qty) ? `${fmtQty(move.reserved_qty)} ${productUom}` : ''}
                    </TableCell>
                  )}
                  {!isNew && !isDraft && (
                    <TableCell sx={cellSx} align="right">
                      {move && isOpen && move.state !== 'cancel' && canWrite ? (
                        tracked ? (
                          <Tooltip title="Set by the lot / serial numbers">
                            <span>{fmtQty(move.quantity) || '0'}</span>
                          </Tooltip>
                        ) : (
                          <TextField variant="standard" value={doneValue}
                            onChange={(e) => setDone((prev) => ({ ...prev, [line.id]: e.target.value }))}
                            inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
                        )
                      ) : fmtQty(move?.quantity)}
                    </TableCell>
                  )}
                  {!isNew && !isDraft && trackedShown && (
                    <TableCell sx={cellSx}>
                      {tracked && move && (() => {
                        const names = lotNamesOf(move);
                        const missing = needsLots(move, product, incoming);
                        const editableLots = isOpen && move.state !== 'cancel' && canWrite;
                        return (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
                            {names.slice(0, 3).map((n, i) => (
                              <Chip key={`${n}-${i}`} size="small" label={n} sx={{ height: 24, fontSize: 'var(--font-sm)' }} />
                            ))}
                            {names.length > 3 && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>+{names.length - 3}</Typography>}
                            {editableLots && (
                              <Button size="small" variant={missing ? 'contained' : 'text'} color={missing ? 'warning' : 'primary'}
                                sx={{ ...actionSx, height: 26 }} onClick={() => setLotMove(move)}
                                startIcon={<QrCode2Outlined sx={{ fontSize: 16 }} />}>
                                {names.length ? 'Edit' : (product.tracking === 'serial' ? 'Enter serial numbers' : 'Enter lots')}
                              </Button>
                            )}
                          </Box>
                        );
                      })()}
                    </TableCell>
                  )}
                  {!isNew && !isDraft && (
                    <TableCell sx={{ ...cellSx, color: 'var(--text-secondary)' }}>{MOVE_STATES[move?.state] || move?.state || ''}</TableCell>
                  )}
                  <TableCell sx={cellSx}>
                    {editable && (
                      <IconButton size="small" onClick={() => { setForm((prev) => ({ ...prev, moves: prev.moves.filter((_, i) => i !== index) })); setDirty(true); }}>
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
      {(isNew || isDraft) && canWrite && (
        <Button size="small" sx={{ ...actionSx, mt: 1 }} startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
          onClick={() => { setForm((prev) => ({ ...prev, moves: [...prev.moves, { product_id: '', product_uom_qty: '1', product_uom_id: '' }] })); setDirty(true); }}>
          Add a product
        </Button>
      )}
      {isOpen && missingLots.length > 0 && canWrite && (
        <Alert severity="warning" sx={{ mt: 1.5, fontSize: 'var(--font-sm)' }}
          action={(
            <Button size="small" color="inherit" sx={actionSx} onClick={() => setLotMove(missingLots[0])}>
              {incoming ? 'Enter numbers' : 'Choose'}
            </Button>
          )}>
          {missingLots.length === 1 ? lookups.name.product(missingLots[0].product_id) : `${missingLots.length} products`}
          {' '}{missingLots.length === 1 ? 'is' : 'are'} tracked by lot / serial number:{' '}
          {incoming ? 'enter the numbers received' : 'choose the numbers taken from stock'} before validating.
        </Alert>
      )}
      {isOpen && (
        <Alert severity="info" sx={{ mt: 1.5, fontSize: 'var(--font-sm)' }}>
          Done is what was really moved (empty: the reserved quantity when validating). Validating less than the demand
          asks for a backorder or cancels the rest, per the inventory settings.
        </Alert>
      )}
      <TextField label="Note" multiline minRows={2} fullWidth size="small" sx={{ mt: 2 }} value={form.note}
        disabled={isFinished || !canWrite} onChange={(e) => change('note', e.target.value)} {...fieldSx} />

      <Dialog open={backorderAsk} onClose={() => setBackorderAsk(false)}>
        <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>Create a backorder?</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: 'var(--font-base)' }}>
            Some products are not fully done. Create a backorder to process the rest later, or cancel the rest.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button size="small" sx={actionSx} onClick={() => setBackorderAsk(false)}>Discard</Button>
          <Button size="small" sx={actionSx} onClick={() => { setBackorderAsk(false); validateNow(false); }}>No Backorder</Button>
          <Button size="small" variant="contained" sx={actionSx} onClick={() => { setBackorderAsk(false); validateNow(true); }}>
            Create Backorder
          </Button>
        </DialogActions>
      </Dialog>
      <LotLinesDialog open={Boolean(lotMove)} move={lotMove} lookups={lookups} incoming={incoming}
        product={lotMove ? lookups.byId.products.get(lotMove.product_id) : null}
        onClose={() => setLotMove(null)} onApply={applyLots} />
      <ReturnDialog open={returnOpen} picking={record} lookups={lookups} onClose={() => setReturnOpen(false)}
        onCreated={(created) => { setReturnOpen(false); onOpenPicking(created.id, true); }} />
    </FormView>
  );
}
