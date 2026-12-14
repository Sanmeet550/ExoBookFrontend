import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button } from '@mui/material';
import { FactCheckOutlined } from '@mui/icons-material';
import { DynamicListView } from '../common';
import { useCompany } from '../../context/CompanyContext';
import { useAuth } from '../../context/AuthContext';
import { quantService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import { actionSx, fmtQty, isPositive, useStockLookups } from './stockShared';

/**
 * Inventory > Stock on Hand: the quants (quantity per product, internal location and lot), read-only.
 * Quantities change only through validated transfers, adjustments and scrap. "Check Integrity" compares
 * them with the replay of every done move (backend: /stock/integrity/quants).
 */
const config = {
  title: 'Stock on Hand',
  registryModel: 'stock_quant',
  subtitle: 'Quantities per product, location and lot',
  primaryKey: 'id',
  readOnly: true,
  searchFilters: [
    { key: 'reserved', label: 'Reserved', group: 'qty', domain: { match: 'all', conditions: [{ field: 'has_reserved', operator: '=', value: true }] } },
    { key: 'negative', label: 'Negative Stock', group: 'qty', domain: { match: 'all', conditions: [{ field: 'is_negative', operator: '=', value: true }] } },
  ],
  columns: [
    { field: 'product_name', headerName: 'Product', flex: 1.5, sortable: true },
    { field: 'location_name', headerName: 'Location', flex: 1.2, sortable: true },
    { field: 'lot_name', headerName: 'Lot / Serial', width: 140, sortable: true },
    { field: 'quantity_label', headerName: 'On Hand', width: 110, align: 'right' },
    { field: 'reserved_label', headerName: 'Reserved', width: 110, align: 'right' },
    { field: 'available_label', headerName: 'Available', width: 110, align: 'right' },
    { field: 'uom_name', headerName: 'Unit', width: 90 },
    { field: 'in_date_label', headerName: 'Incoming Date', width: 140, sortable: true },
  ],
};

export default function StockOnHand() {
  const { activeCompanyId } = useCompany();
  const { isAdmin } = useAuth();
  const lookups = useStockLookups();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [integrity, setIntegrity] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await quantService.list());
    } catch (err) {
      setError(err.message || 'Failed to load the stock.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const data = rows
    .filter((q) => isPositive(q.quantity) || isPositive(q.reserved_quantity) || String(q.quantity).startsWith('-'))
    .map((q) => {
      const product = lookups.byId.products.get(q.product_id);
      return {
        ...q,
        product_name: lookups.name.product(q.product_id),
        location_name: lookups.name.location(q.location_id),
        lot_name: lookups.name.lot(q.lot_id),
        uom_name: lookups.name.uom(product?.uom_id),
        quantity_label: fmtQty(q.quantity),
        reserved_label: fmtQty(q.reserved_quantity),
        available_label: fmtQty(q.available_quantity),
        in_date_label: formatDateTime(q.in_date),
        has_reserved: isPositive(q.reserved_quantity),
        is_negative: String(q.quantity).startsWith('-'),
      };
    });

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
      <DynamicListView
        config={config}
        data={data}
        loading={loading || !lookups.ready}
        error={error}
        onRefresh={loadData}
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Stock on Hand' }]}
      />
    </Box>
  );
}
