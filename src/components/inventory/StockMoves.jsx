import { useCallback, useMemo, useState } from 'react';
import { Box, CircularProgress } from '@mui/material';
import { DynamicListView } from '../common';
import { useCompany } from '../../context/CompanyContext';
import { formatDateTime } from '../../utils/dateTime';
import { MOVE_STATES, PICKING_STATE_COLORS, fmtQty, useSearchIds, useStockLookups } from './stockShared';

/**
 * Inventory > Moves History: every stock move (done ones are the stock ledger), read-only, one page at a time
 * from the server (POST /records/stock_move/search).
 * Done moves are never edited: corrections are returns, adjustments or scrap.
 *
 * Incoming / Outgoing compare the locations' usage: stock locations are internal and transit, the others
 * (vendors, customers, inventory loss, production...) are few, so the filters list those location ids.
 */
const STOCK_USAGES = ['internal', 'transit'];

const configWith = (outside) => ({
  title: 'Moves History',
  registryModel: 'stock_move',
  subtitle: 'Every stock movement',
  primaryKey: 'id',
  readOnly: true,
  defaultOrderBy: 'date_label',
  defaultOrder: 'desc',
  searchFilters: [
    { key: 'done', label: 'Done', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'done' }] } },
    // into stock: from a location outside the stock to one inside it; out of stock: the reverse
    { key: 'incoming', label: 'Incoming', group: 'dir', domain: { match: 'all', conditions: [
      { field: 'location_id', operator: 'in', value: outside },
      { field: 'location_dest_id', operator: 'not in', value: outside },
    ] } },
    { key: 'outgoing', label: 'Outgoing', group: 'dir', domain: { match: 'all', conditions: [
      { field: 'location_id', operator: 'not in', value: outside },
      { field: 'location_dest_id', operator: 'in', value: outside },
    ] } },
    { key: 'inventory', label: 'Adjustments', group: 'kind', domain: { match: 'all', conditions: [{ field: 'is_inventory', operator: '=', value: true }] } },
    { key: 'scrap', label: 'Scrap', group: 'kind', domain: { match: 'all', conditions: [{ field: 'scrap_id', operator: 'set' }] } },
  ],
  columns: [
    { field: 'date_label', headerName: 'Date', width: 140, sortable: true },
    { field: 'reference', headerName: 'Reference', width: 150, sortable: true },
    { field: 'product_name', headerName: 'Product', flex: 1.4 },
    { field: 'lots_label', headerName: 'Lot / Serial', width: 130 },
    { field: 'location_name', headerName: 'From', flex: 1 },
    { field: 'location_dest_name', headerName: 'To', flex: 1 },
    { field: 'quantity_label', headerName: 'Quantity', width: 100, align: 'right' },
    { field: 'uom_name', headerName: 'Unit', width: 80 },
    { field: 'state_label', headerName: 'Status', width: 120, type: 'chip', chipColors: { ...PICKING_STATE_COLORS, 'Partially Available': 'info' } },
  ],
});
const SORT_FIELDS = { date_label: 'date', state_label: 'state' };
const NO_ROWS = [];
const FIELDS = [
  'reference', 'date', 'product_id', 'location_id', 'location_dest_id', 'quantity', 'product_uom_qty', 'product_uom_id',
  'state', 'scrap_id', 'is_inventory', 'picking_id', 'origin', 'move_lot_ids', 'move_lot_names',
];

export default function StockMoves() {
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const outside = useSearchIds('location', [['usage', 'not in', STOCK_USAGES]]);
  const [reloadKey, setReloadKey] = useState(0);
  const config = useMemo(() => configWith(outside.ids), [outside.ids]);

  const mapRecord = useCallback((m) => ({
    ...m,
    date_label: formatDateTime(m.date),
    product_name: m.product_id__display || '',
    lots_label: [...(m.move_lot_ids || []).map((id) => lookups.name.lot(id)), ...(m.move_lot_names || [])]
      .filter(Boolean).join(', '),
    location_name: m.location_id__display || '',
    location_dest_name: m.location_dest_id__display || '',
    quantity_label: fmtQty(m.state === 'done' ? m.quantity : m.product_uom_qty),
    uom_name: m.product_uom_id__display || '',
    state_label: MOVE_STATES[m.state] || m.state,
  }), [lookups]);

  const server = useMemo(() => ({
    model: 'stock_move',
    mapRecord,
    fields: FIELDS,
    sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [mapRecord, reloadKey, activeCompanyId]);

  if (!outside.ready) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={24} /></Box>;
  }
  return (
    <DynamicListView
      config={config}
      data={NO_ROWS}
      server={server}
      onRefresh={() => setReloadKey((key) => key + 1)}
      breadcrumbs={[{ label: 'Inventory' }, { label: 'Moves History' }]}
    />
  );
}
