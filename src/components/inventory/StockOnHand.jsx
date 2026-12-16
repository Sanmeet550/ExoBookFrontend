import { useCallback, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress } from '@mui/material';
import { FactCheckOutlined } from '@mui/icons-material';
import { DynamicListView } from '../common';
import { useCompany } from '../../context/CompanyContext';
import { useAuth } from '../../context/AuthContext';
import { quantService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import { actionSx, fmtQty, useSearchIds, useStockLookups } from './stockShared';

const NO_ROWS = [];

/**
 * Inventory > Stock on Hand: the quants (quantity per product, internal location and lot), read-only, one page at
 * a time from the server (POST /records/stock_quant/search).
 * Quantities change only through validated transfers, adjustments and scrap. "Check Integrity" compares
 * them with the replay of every done move (backend: /stock/integrity/quants).
 */
// Zero rows are hidden (nothing on hand, nothing reserved), as everywhere in Odoo.
const NOT_EMPTY = ['|', ['quantity', '!=', 0], ['reserved_quantity', '>', 0]];
const config = {
  title: 'Stock on Hand',
  registryModel: 'stock_quant',
  subtitle: 'Quantities per product, location and lot',
  primaryKey: 'id',
  readOnly: true,
  searchFilters: [
    { key: 'reserved', label: 'Reserved', group: 'qty', domain: { match: 'all', conditions: [{ field: 'reserved_quantity', operator: '>', value: 0 }] } },
    { key: 'negative', label: 'Negative Stock', group: 'qty', domain: { match: 'all', conditions: [{ field: 'quantity', operator: '<', value: 0 }] } },
  ],
  columns: [
    { field: 'product_name', headerName: 'Product', flex: 1.5 },
    { field: 'location_name', headerName: 'Location', flex: 1.2 },
    { field: 'lot_name', headerName: 'Lot / Serial', width: 140 },
    { field: 'quantity_label', headerName: 'On Hand', width: 110, align: 'right', sortable: true },
    { field: 'reserved_label', headerName: 'Reserved', width: 110, align: 'right', sortable: true },
    { field: 'available_label', headerName: 'Available', width: 110, align: 'right' },
    { field: 'uom_name', headerName: 'Unit', width: 90 },
    { field: 'in_date_label', headerName: 'Incoming Date', width: 140, sortable: true },
  ],
};
const SORT_FIELDS = { quantity_label: 'quantity', reserved_label: 'reserved_quantity', in_date_label: 'in_date' };

export default function StockOnHand() {
  const { activeCompanyId } = useCompany();
  const { isAdmin } = useAuth();
  const lookups = useStockLookups();
  const [reloadKey, setReloadKey] = useState(0);
  const [integrity, setIntegrity] = useState(null);
  // Internal locations only: quants are kept in stock locations (internal and transit), so leave the transit ones out.
  const transit = useSearchIds('location', [['usage', '=', 'transit']]);

  const mapRecord = useCallback((q) => ({
    ...q,
    product_name: q.product_id__display || '',
    location_name: q.location_id__display || '',
    lot_name: q.lot_id__display || '',
    uom_name: lookups.name.uom(q.product_uom_id),
    quantity_label: fmtQty(q.quantity),
    reserved_label: fmtQty(q.reserved_quantity),
    available_label: fmtQty(q.available_quantity),
    in_date_label: formatDateTime(q.in_date),
  }), [lookups]);

  const server = useMemo(() => ({
    model: 'stock_quant',
    domain: transit.ids.length ? ['&', ['location_id', 'not in', transit.ids], ...NOT_EMPTY] : NOT_EMPTY,
    mapRecord,
    sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [transit.ids, mapRecord, reloadKey, activeCompanyId]);

  const checkIntegrity = async () => {
    try {
      const drift = await quantService.integrity();
      setIntegrity(drift.length === 0
        ? { severity: 'success', text: 'Stock is consistent: every quantity matches the history of done moves.' }
        : { severity: 'error', text: `${drift.length} stock quantity(ies) differ from the move history. Contact your administrator.` });
    } catch (err) {
      setIntegrity({ severity: 'error', text: err.message || 'The check failed.' });
    }
  };

  return (
    <Box>
      {isAdmin && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
          <Button size="small" variant="outlined" sx={actionSx} onClick={checkIntegrity}
            startIcon={<FactCheckOutlined sx={{ fontSize: 15 }} />}>
            Check Integrity
          </Button>
        </Box>
      )}
      {integrity && (
        <Alert severity={integrity.severity} sx={{ mb: 1, fontSize: '0.75rem' }} onClose={() => setIntegrity(null)}>
          {integrity.text}
        </Alert>
      )}
      {transit.ready ? (
        <DynamicListView
          config={config}
          data={NO_ROWS}
          server={server}
          onRefresh={() => setReloadKey((key) => key + 1)}
          breadcrumbs={[{ label: 'Inventory' }, { label: 'Stock on Hand' }]}
        />
      ) : (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={24} /></Box>
      )}
    </Box>
  );
}
