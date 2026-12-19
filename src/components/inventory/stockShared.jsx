import { useEffect, useMemo, useState } from 'react';
import { Box, Chip } from '@mui/material';
import apiClient from '../../services/apiClient';
import { useCompany } from '../../context/CompanyContext';

/**
 * Shared pieces of the Inventory screens (components/inventory): status labels, quantity formatting, the
 * type-ahead domains of the stock dropdowns, and the lookups (products, units, locations, partners,
 * operation types, lots) the forms show names from: only the records on screen are loaded, never a whole table.
 * The stock API returns ids and exact decimal strings (INVENTORY_WORKFLOW.md "Stock API").
 */
export const PICKING_STATES = {
  draft: 'Draft', waiting: 'Waiting Another Operation', confirmed: 'Waiting', assigned: 'Ready', done: 'Done',
  cancel: 'Cancelled',
};
export const PICKING_STATE_COLORS = {
  Draft: 'default', 'Waiting Another Operation': 'warning', Waiting: 'warning', Ready: 'info', Done: 'success',
  Cancelled: 'default',
};
export const MOVE_STATES = { ...PICKING_STATES, partially_available: 'Partially Available' };
export const PICKING_CODES = { incoming: 'Receipt', outgoing: 'Delivery', internal: 'Internal' };
export const ADJUSTMENT_STATES = {
  draft: 'Draft', counting: 'Counting', to_approve: 'Waiting Approval', approved: 'Approved', done: 'Done',
  cancel: 'Cancelled',
};
export const ADJUSTMENT_STATE_COLORS = {
  Draft: 'default', Counting: 'info', 'Waiting Approval': 'warning', Approved: 'info', Done: 'success',
  Cancelled: 'default',
};
export const SCRAP_STATES = { draft: 'Draft', done: 'Done' };
export const RESERVATION_METHODS = [
  { value: 'at_confirm', label: 'At confirmation' },
  { value: 'manual', label: 'Manually' },
  { value: 'by_date', label: 'Before scheduled date' },
];

export const actionSx = { height: 28, fontSize: '0.6875rem', textTransform: 'none' };
export const headCellSx = { fontWeight: 600, color: '#475569', fontSize: '0.6875rem', py: 0.75 };
export const cellSx = { fontSize: '0.75rem', py: 0.75 };

/** "12.500000" -> "12.5"; empty and invalid values -> ''. Never rounds: quantities are exact decimals. */
export const fmtQty = (value) => {
  if (value === null || value === undefined || value === '') return '';
  let text = String(value);
  if (/^-?\d+(\.\d+)?[eE][+-]?\d+$/.test(text)) text = Number(text).toFixed(6); // "0E-8" from older servers
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text;
  const [whole, fraction = ''] = text.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const shown = trimmed ? `${grouped}.${trimmed}` : grouped;
  return /^-[0,.]*$/.test(shown) ? shown.slice(1) : shown; // no "-0"
};

/** Exact sum of decimal strings, as a string (6 decimals, the QTY precision). */
export const sumQty = (values) => {
  const SCALE = 1000000n;
  const toUnits = (value) => {
    const text = String(value ?? '0');
    const negative = text.startsWith('-');
    const [whole, fraction = ''] = text.replace('-', '').split('.');
    const units = BigInt(whole || '0') * SCALE + BigInt((fraction + '000000').slice(0, 6));
    return negative ? -units : units;
  };
  const total = values.reduce((acc, value) => acc + toUnits(value), 0n);
  const negative = total < 0n;
  const abs = negative ? -total : total;
  return `${negative ? '-' : ''}${abs / SCALE}.${String(abs % SCALE).padStart(6, '0')}`;
};

/** The server's explanation: field messages when there are ("Validation failed." alone says nothing). */
export const errorText = (err, fallback = 'The request failed.') => {
  const fields = Object.values(err?.fieldErrors || {}).filter(Boolean);
  return fields.length ? fields.join(' ') : (err?.message || fallback);
};

export const isPositive = (value) => /[1-9]/.test(String(value ?? '')) && !String(value).startsWith('-');

export function StateBar({ steps, labels, state }) {
  const shown = steps.includes(state) ? steps : [...steps, state];
  return (
    <Box sx={{ display: 'flex', gap: 0.5 }}>
      {shown.map((step) => (
        <Chip key={step} size="small" label={labels[step] || step}
          sx={{ height: 22, fontSize: '0.625rem', fontWeight: 700,
            bgcolor: step === state ? '#262755' : '#F1F5F9', color: step === state ? '#FFFFFF' : '#64748B' }} />
      ))}
    </Box>
  );
}

// ---------------------------------------------------------------- dropdowns (type-ahead, Many2oneField `model`)
/** Backend tables of the stock dropdowns (Many2oneField model=...). */
export const STOCK_MODELS = {
  products: 'product', uoms: 'uom', locations: 'location', partners: 'partner', warehouses: 'warehouse',
  lots: 'stock_lot', reasons: 'stock_adjustment_reason', pickingTypes: 'stock_picking_type', pickings: 'stock_picking',
};

/** Filters of the stock dropdowns: the same choices the screens used to offer from the full tables. */
export const stockDomains = {
  products: [['product_type', '!=', 'service']],             // storable and consumable products
  locations: [['usage', '!=', 'view']],
  internalLocations: [['usage', '=', 'internal']],
  // transfers only: the Manufacturing type (mrp_operation) numbers manufacturing orders
  pickingTypes: (code) => (code ? [['active', '=', true], ['code', '=', code]]
    : [['active', '=', true], ['code', '!=', 'mrp_operation']]),
  reasons: (appliesTo) => (appliesTo
    ? [['active', '=', true], ['applies_to', 'in', ['both', appliesTo]]] : [['active', '=', true]]),
  lotsOf: (productId) => [['product_id', '=', productId ? Number(productId) : 0]],
};

/** POST /records/{model}/search -> rows (one page, at most 500). */
export const searchRecords = async (model, domain, { fields, order, limit = 500 } = {}) => {
  const result = await apiClient.post(`/records/${model}/search`, { domain, order, limit, ...(fields ? { fields } : {}) });
  return result?.records || [];
};

/** Ids of the records matching a domain (small sets: operation types of a code, virtual locations...). */
export const searchIds = async (model, domain) => (await searchRecords(model, domain, { fields: ['id'] })).map((row) => row.id);

/** useSearchIds(model, domain): ids for a domain filter of a list ({ ids, ready }); reloads on a company switch. */
export function useSearchIds(model, domain, enabled = true) {
  const { activeCompanyId } = useCompany();
  const key = JSON.stringify(domain);
  const [state, setState] = useState({ ids: [], ready: false });
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    setState((prev) => ({ ...prev, ready: false }));
    searchIds(model, JSON.parse(key))
      .then((ids) => alive && setState({ ids, ready: true }))
      .catch(() => alive && setState({ ids: [], ready: true }));
    return () => {
      alive = false;
    };
  }, [model, key, enabled, activeCompanyId]);
  return state;
}

// ---------------------------------------------------------------- lookups of the records on screen
// Each kind: its table and the columns the screens read (names, units, tracking, default locations...).
const KINDS = {
  products: { model: 'product', fields: ['name', 'code', 'uom_id', 'tracking', 'product_type'] },
  uoms: { model: 'uom', fields: ['name'] },
  locations: { model: 'location', fields: ['name', 'complete_name', 'usage'] },
  partners: { model: 'partner', fields: ['name'] },
  warehouses: { model: 'warehouse', fields: ['name'] },
  lots: { model: 'stock_lot', fields: ['name', 'product_id'] },
  reasons: { model: 'stock_adjustment_reason', fields: ['name', 'applies_to', 'active'] },
  pickingTypes: {
    model: 'stock_picking_type',
    fields: ['name', 'code', 'warehouse_id', 'default_location_src_id', 'default_location_dest_id', 'active'],
  },
  pickings: { model: 'stock_picking', fields: ['name'] },
};

// Module cache shared by the stock screens: kind -> Map<id, row | null (not visible)>.
const cache = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, new Map()]));
const queued = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, []]));        // [{ ids, resolve }]
const pending = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, new Map()])); // id -> Promise
const listeners = new Set();
let flushTimer = null;
let cacheCompany;

const notifyListeners = () => listeners.forEach((listener) => listener());

const flush = async () => {
  flushTimer = null;
  await Promise.all(Object.keys(KINDS).map(async (kind) => {
    const batches = queued[kind].splice(0);
    if (!batches.length) return;
    const ids = [...new Set(batches.flatMap((batch) => batch.ids))];
    try {
      for (let i = 0; i < ids.length; i += 500) {
        const chunk = ids.slice(i, i + 500);
        const rows = await searchRecords(KINDS[kind].model, [['id', 'in', chunk]], { fields: KINDS[kind].fields });
        chunk.forEach((id) => cache[kind].set(id, null));
        rows.forEach((row) => cache[kind].set(row.id, row));
      }
    } catch {
      ids.forEach((id) => { if (!cache[kind].has(id)) cache[kind].set(id, null); });
    }
    ids.forEach((id) => pending[kind].delete(id));
    batches.forEach((batch) => batch.resolve());
  }));
  notifyListeners();
};

/** Loads the records of a kind not cached yet (batched with the other requests of the moment). */
const request = (kind, ids) => {
  const wanted = [...new Set(ids.map(Number).filter((id) => id && !cache[kind].has(id)))];
  const waits = wanted.filter((id) => pending[kind].has(id)).map((id) => pending[kind].get(id));
  const fresh = wanted.filter((id) => !pending[kind].has(id));
  if (fresh.length) {
    const promise = new Promise((resolve) => queued[kind].push({ ids: fresh, resolve }));
    fresh.forEach((id) => pending[kind].set(id, promise));
    waits.push(promise);
    if (!flushTimer) flushTimer = setTimeout(flush, 0);
  }
  return Promise.all(waits);
};

/** Forget the cached stock lookups (after creating lots, editing operation types...): reloaded when shown. */
export const clearStockLookups = (kinds = Object.keys(KINDS)) => {
  kinds.forEach((kind) => cache[kind].clear());
  notifyListeners();
};

/**
 * useStockLookups(): names and details of the records a screen shows, loaded on demand (only the ids asked for,
 * in one request per table), never the whole tables.
 *   byId.products.get(id)     the cached row (undefined while it loads; asking starts the load)
 *   name.product(id) ...      its label ('' while it loads)
 *   load(kind, ids)           Promise<Map id -> row>, e.g. the operation type just picked in a dropdown
 */
export function useStockLookups() {
  const { activeCompanyId } = useCompany();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((n) => n + 1);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, []);
  useEffect(() => {
    if (cacheCompany !== undefined && cacheCompany !== activeCompanyId) clearStockLookups();
    cacheCompany = activeCompanyId;
  }, [activeCompanyId]);

  return useMemo(() => {
    const getter = (kind) => ({
      get: (id) => {
        if (id === null || id === undefined || id === '') return undefined;
        const key = Number(id);
        if (!cache[kind].has(key)) {
          request(kind, [key]);
          return undefined;
        }
        return cache[kind].get(key) || undefined;
      },
    });
    const byId = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, getter(kind)]));
    const productLabel = (p) => (p.code ? `[${p.code}] ${p.name}` : p.name);
    const locationLabel = (l) => l.complete_name || l.name;
    const typeLabel = (t) => (t.warehouse_id__display ? `${t.warehouse_id__display}: ${t.name}` : t.name);
    const nameOf = (kind, label) => (id) => {
      if (id === null || id === undefined || id === '') return '';
      const key = Number(id);
      const row = byId[kind].get(key);
      if (row) return label(row);
      return cache[kind].has(key) ? `#${id}` : ''; // not visible / deleted, or still loading
    };
    const name = {
      product: nameOf('products', productLabel),
      uom: nameOf('uoms', (u) => u.name),
      location: nameOf('locations', locationLabel),
      partner: nameOf('partners', (p) => p.name),
      warehouse: nameOf('warehouses', (w) => w.name),
      lot: nameOf('lots', (l) => l.name),
      reason: nameOf('reasons', (r) => r.name),
      pickingType: nameOf('pickingTypes', typeLabel),
      picking: nameOf('pickings', (p) => p.name),
    };
    const load = async (kind, ids) => {
      await request(kind, ids);
      return new Map(ids.map((id) => [Number(id), cache[kind].get(Number(id)) || undefined]));
    };
    return { ready: true, byId, name, load, version };
  }, [version]);
}
