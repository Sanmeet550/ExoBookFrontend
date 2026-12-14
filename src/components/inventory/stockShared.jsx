import { useEffect, useMemo, useState } from 'react';
import { Box, Chip } from '@mui/material';
import { relationCacheService } from '../../services/relationCacheService';
import { pickingTypeService } from '../../services/resources/stockService';
import { useCompany } from '../../context/CompanyContext';

/**
 * Shared pieces of the Inventory screens (components/inventory): status labels, quantity formatting and
 * the lookups (products, units, locations, partners, operation types, lots) every stock screen shows
 * names from. The stock API returns ids and exact decimal strings (INVENTORY_WORKFLOW.md "Stock API").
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

const ENDPOINTS = {
  products: '/product/view/all',
  uoms: '/uom/view/all',
  locations: '/location/view/all',
  partners: '/partner/view/all',
  warehouses: '/warehouse/view/all',
  lots: '/stock/lot/view/all',
  reasons: '/stock/reason/view/all',
};

/** Forget the cached stock lookups (after creating a lot or a reason, the next screen reloads them). */
export const clearStockLookups = () => {
  relationCacheService.clear(ENDPOINTS.lots);
  relationCacheService.clear(ENDPOINTS.reasons);
};

/**
 * useStockLookups(): { ready, products, uoms, locations, partners, warehouses, lots, reasons, pickingTypes,
 * byId: {products: Map, ...}, name: {product(id), uom(id), location(id), partner(id), lot(id), ...},
 * options: {products: [{value, label}], ...} }
 */
export function useStockLookups({ reload = 0 } = {}) {
  const { activeCompanyId } = useCompany();
  const [state, setState] = useState({ ready: false });

  useEffect(() => {
    let alive = true;
    const keys = Object.keys(ENDPOINTS);
    Promise.all([
      ...keys.map((key) => relationCacheService.getRelationRecords(ENDPOINTS[key])),
      pickingTypeService.list().catch(() => []),
    ]).then((results) => {
      if (!alive) return;
      const next = { ready: true };
      keys.forEach((key, index) => { next[key] = results[index]; });
      next.pickingTypes = Array.isArray(results[keys.length]) ? results[keys.length] : [];
      setState(next);
    });
    return () => {
      alive = false;
    };
  }, [activeCompanyId, reload]);

  return useMemo(() => {
    const list = (key) => state[key] || [];
    const map = (key) => new Map(list(key).map((row) => [row.id, row]));
    const byId = {
      products: map('products'), uoms: map('uoms'), locations: map('locations'), partners: map('partners'),
      warehouses: map('warehouses'), lots: map('lots'), reasons: map('reasons'), pickingTypes: map('pickingTypes'),
    };
    const productLabel = (p) => (p.code ? `[${p.code}] ${p.name}` : p.name);
    const locationLabel = (l) => l.complete_name || l.name;
    const typeLabel = (t) => {
      const warehouse = byId.warehouses.get(t.warehouse_id);
      return warehouse ? `${warehouse.name}: ${t.name}` : t.name;
    };
    const nameOf = (key, label) => (id) => {
      if (id === null || id === undefined || id === '') return '';
      const row = byId[key].get(Number(id));
      return row ? label(row) : `#${id}`;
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
    };
    const storable = list('products').filter((p) => String(p.product_type || '').toUpperCase() !== 'SERVICE');
    const options = {
      products: storable.map((p) => ({ value: p.id, label: productLabel(p) })),
      uoms: list('uoms').map((u) => ({ value: u.id, label: u.name })),
      locations: list('locations').filter((l) => l.usage !== 'view').map((l) => ({ value: l.id, label: locationLabel(l) })),
      internalLocations: list('locations').filter((l) => l.usage === 'internal').map((l) => ({ value: l.id, label: locationLabel(l) })),
      partners: list('partners').map((p) => ({ value: p.id, label: p.name })),
      warehouses: list('warehouses').map((w) => ({ value: w.id, label: w.name })),
      pickingTypes: list('pickingTypes').filter((t) => t.active !== false).map((t) => ({ value: t.id, label: typeLabel(t) })),
      reasons: (appliesTo) => list('reasons')
        .filter((r) => r.active !== false && (!appliesTo || r.applies_to === 'both' || r.applies_to === appliesTo))
        .map((r) => ({ value: r.id, label: r.name })),
      lotsOf: (productId) => list('lots').filter((l) => l.product_id === Number(productId)).map((l) => ({ value: l.id, label: l.name })),
    };
    return { ...state, byId, name, options };
  }, [state]);
}
