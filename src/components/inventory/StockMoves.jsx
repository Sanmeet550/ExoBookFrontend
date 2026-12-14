import { useCallback, useEffect, useState } from 'react';
import { DynamicListView } from '../common';
import { useCompany } from '../../context/CompanyContext';
import { stockMoveService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import { MOVE_STATES, PICKING_STATE_COLORS, fmtQty, useStockLookups } from './stockShared';

/**
 * Inventory > Moves History: every stock move (done ones are the stock ledger), read-only.
 * Done moves are never edited: corrections are returns, adjustments or scrap.
 */
const config = {
  title: 'Moves History',
  registryModel: 'stock_move',
  subtitle: 'Every stock movement',
  primaryKey: 'id',
  readOnly: true,
  searchFilters: [
    { key: 'done', label: 'Done', group: 'state', domain: { match: 'all', conditions: [{ field: 'state', operator: '=', value: 'done' }] } },
    { key: 'incoming', label: 'Incoming', group: 'dir', domain: { match: 'all', conditions: [{ field: 'direction', operator: '=', value: 'in' }] } },
    { key: 'outgoing', label: 'Outgoing', group: 'dir', domain: { match: 'all', conditions: [{ field: 'direction', operator: '=', value: 'out' }] } },
    { key: 'inventory', label: 'Adjustments', group: 'kind', domain: { match: 'all', conditions: [{ field: 'is_inventory', operator: '=', value: true }] } },
    { key: 'scrap', label: 'Scrap', group: 'kind', domain: { match: 'all', conditions: [{ field: 'is_scrap', operator: '=', value: true }] } },
  ],
  columns: [
    { field: 'date_label', headerName: 'Date', width: 140, sortable: true },
    { field: 'reference', headerName: 'Reference', width: 150, sortable: true },
    { field: 'product_name', headerName: 'Product', flex: 1.4, sortable: true },
    { field: 'lots_label', headerName: 'Lot / Serial', width: 130 },
    { field: 'location_name', headerName: 'From', flex: 1 },
    { field: 'location_dest_name', headerName: 'To', flex: 1 },
    { field: 'quantity_label', headerName: 'Quantity', width: 100, align: 'right' },
    { field: 'uom_name', headerName: 'Unit', width: 80 },
    { field: 'state_label', headerName: 'Status', width: 120, type: 'chip', chipColors: { ...PICKING_STATE_COLORS, 'Partially Available': 'info' } },
  ],
};

const STOCKED = new Set(['internal', 'transit']);

export default function StockMoves() {
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await stockMoveService.list());
    } catch (err) {
      setError(err.message || 'Failed to load the moves.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const usage = (id) => lookups.byId.locations.get(id)?.usage;
  const data = rows.map((m) => {
    const fromStock = STOCKED.has(usage(m.location_id));
    const toStock = STOCKED.has(usage(m.location_dest_id));
    const lots = [...new Set((m.move_line_ids || []).map((l) => l.lot_name || lookups.name.lot(l.lot_id)).filter(Boolean))];
    return {
      ...m,
      date_label: formatDateTime(m.date),
      product_name: lookups.name.product(m.product_id),
      lots_label: lots.join(', '),
      location_name: lookups.name.location(m.location_id),
      location_dest_name: lookups.name.location(m.location_dest_id),
      quantity_label: fmtQty(m.state === 'done' ? m.quantity : m.product_uom_qty),
      uom_name: lookups.name.uom(m.product_uom_id),
      state_label: MOVE_STATES[m.state] || m.state,
      direction: fromStock === toStock ? 'internal' : toStock ? 'in' : 'out',
      is_scrap: Boolean(m.scrap_id),
    };
  });

  return (
    <DynamicListView
      config={config}
      data={data}
      loading={loading || !lookups.ready}
      error={error}
      onRefresh={loadData}
      breadcrumbs={[{ label: 'Inventory' }, { label: 'Moves History' }]}
    />
  );
}
