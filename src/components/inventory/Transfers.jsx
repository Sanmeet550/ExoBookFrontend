import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Chip } from '@mui/material';
import { DynamicListView } from '../common';
import { orderCrumbs, transferFilter } from '../../navigation/recordLinks';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { pickingService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import TransferForm from './TransferForm';
import { PICKING_CODES, PICKING_STATES, PICKING_STATE_COLORS, errorText, useStockLookups } from './stockShared';

/**
 * Inventory > Receipts / Deliveries / Internal Transfers / All Transfers: the transfers of one Operation Type
 * (`operation` = the operation type's code: incoming, outgoing, internal; none = all), including those created
 * from sales and purchase orders and the steps of multi-step routes (backend: api/stock.py, filter `code`).
 *
 * Opened from a purchase / sales order's smart button, the list shows that order's transfers (a removable chip;
 * navigation/recordLinks.js): all of them, returns included (a delivery's return is a receipt), as Odoo's smart
 * buttons do. The breadcrumb then leads back to the order: "Sale Orders / S00012 / Deliveries / WH/OUT/00003".
 */
export const OPERATIONS = {
  incoming: { title: 'Receipts', subtitle: 'Incoming goods: from vendors and purchase orders, and customer returns', create: 'New Receipt', record: 'Receipt' },
  outgoing: { title: 'Deliveries', subtitle: 'Outgoing goods: to customers and from sales orders, and vendor returns', create: 'New Delivery', record: 'Delivery' },
  internal: { title: 'Internal Transfers', subtitle: 'Moves between your own locations', create: 'New Internal Transfer', record: 'Internal Transfer' },
};
const ALL = { title: 'Transfers', menu: 'All Transfers', subtitle: 'Receipts, deliveries and internal transfers', create: 'New Transfer', record: 'Transfer' };

const byState = (key, label, states) => ({
  key, label, group: 'state',
  domain: { match: 'any', conditions: states.map((value) => ({ field: 'state', operator: '=', value })) },
});
const byCode = (key, label, code) => ({
  key, label, group: 'code', domain: { match: 'all', conditions: [{ field: 'picking_type_code', operator: '=', value: code }] },
});

export const transfersConfig = {
  title: 'Transfers',
  registryModel: 'stock_picking',
  subtitle: 'Receipts, deliveries and internal transfers',
  primaryKey: 'id',
  createButtonText: 'New Transfer',
  searchFilters: [
    byState('ready', 'Ready', ['assigned']),
    byState('waiting', 'Waiting', ['confirmed', 'waiting']),
    byState('draft', 'Draft', ['draft']),
    byState('done', 'Done', ['done']),
    byCode('receipts', 'Receipts', 'incoming'),
    byCode('deliveries', 'Deliveries', 'outgoing'),
    byCode('internal', 'Internal', 'internal'),
  ],
  columns: [
    { field: 'name', headerName: 'Reference', width: 150, sortable: true },
    { field: 'type_name', headerName: 'Operation Type', flex: 1, sortable: true },
    { field: 'location_name', headerName: 'From', flex: 1 },
    { field: 'location_dest_name', headerName: 'To', flex: 1 },
    { field: 'partner_name', headerName: 'Contact', flex: 1, sortable: true },
    { field: 'scheduled_label', headerName: 'Scheduled', width: 140, sortable: true },
    { field: 'origin', headerName: 'Source Document', width: 130, sortable: true },
    { field: 'state_label', headerName: 'Status', width: 130, type: 'chip', chipColors: PICKING_STATE_COLORS },
  ],
};

/** The list of one operation type: no Receipts / Deliveries / Internal filters there (the menu is the filter). */
const configFor = (operation) => {
  const op = OPERATIONS[operation];
  if (!op) return transfersConfig;
  return {
    ...transfersConfig,
    title: op.title,
    subtitle: op.subtitle,
    createButtonText: op.create,
    searchFilters: transfersConfig.searchFilters.filter((f) => f.group !== 'code'),
  };
};

export default function Transfers({ operation = null }) {
  const op = OPERATIONS[operation] || ALL;
  const config = useMemo(() => configFor(operation), [operation]);
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const [reload, setReload] = useState(0);
  const lookups = useStockLookups({ reload });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState(() => transferFilter.get());
  // The filter belongs to this visit: leaving the screen forgets it (a page refresh keeps it).
  useEffect(() => () => transferFilter.clear(), []);

  const decorate = useCallback((p) => ({
    ...p,
    type_name: lookups.name.pickingType(p.picking_type_id),
    code_label: PICKING_CODES[p.picking_type_code] || '',
    location_name: lookups.name.location(p.location_id),
    location_dest_name: lookups.name.location(p.location_dest_id),
    partner_name: lookups.name.partner(p.partner_id),
    scheduled_label: formatDateTime(p.scheduled_date),
    state_label: PICKING_STATES[p.state] || p.state,
  }), [lookups]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const { label, ...params } = filter || {};
      // The menu's Operation Type; opened from an order, all of the order's transfers (returns included).
      if (OPERATIONS[operation] && !params.sales_order_id && !params.purchase_order_id) params.code = operation;
      setRows(await pickingService.list(params));
    } catch (err) {
      setListError(errorText(err, 'Failed to load transfers.'));
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, filter, operation]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const data = rows.map(decorate);

  /** Opens a transfer with its moves (list rows have none). */
  const open = async (row) => {
    if (!row) {
      setSelected(null);
      setViewMode('form');
      return;
    }
    try {
      setSelected(await pickingService.getById(row.id));
      setViewMode('form');
    } catch (err) {
      notify.error(errorText(err, 'The transfer could not be opened.'));
    }
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    loadData();
  };

  useRecordRoute({ viewMode, selectedRecord: selected, data, loading, onOpen: open, onClose: close });

  if (viewMode === 'form') {
    return (
      <TransferForm
        record={selected}
        lookups={lookups}
        operation={operation}
        parentLabel={op.menu || op.title}
        newLabel={`New ${op.record}`}
        breadcrumbs={orderCrumbs(filter)}
        records={data}
        onNavigateRecord={open}
        onNew={() => open(null)}
        onBack={close}
        onSaved={(saved, created) => {
          setSelected(saved);
          if (created) notify.success(`${op.record} created.`);
          setRows((prev) => (prev.some((r) => r.id === saved.id)
            ? prev.map((r) => (r.id === saved.id ? { ...r, ...saved } : r)) : [saved, ...prev]));
        }}
        onOpenPicking={async (id, refreshList) => {
          if (refreshList) await loadData();
          open({ id });
        }}
        onDeleted={close}
        onLookupsChanged={() => setReload((n) => n + 1)}
      />
    );
  }

  const clearFilter = () => {
    transferFilter.clear();
    setFilter(null);
  };
  return (
    <Box>
      {filter && (
        <Box sx={{ mb: 1 }}>
          <Chip size="small" color="primary" variant="outlined" onDelete={clearFilter}
            label={`${filter.purchase_order_id ? 'Purchase Order' : 'Sales Order'}: ${filter.label || ''}`}
            sx={{ fontSize: '0.7rem' }} />
        </Box>
      )}
      <DynamicListView
      config={config}
      data={data}
      loading={loading || !lookups.ready}
      error={listError}
      onRowClick={open}
      onCreateClick={() => open(null)}
      onRefresh={loadData}
      breadcrumbs={filter && orderCrumbs(filter).length
        ? [...orderCrumbs(filter), { label: op.menu || op.title }]
        : [{ label: 'Inventory' }, { label: op.menu || op.title }]}
      />
    </Box>
  );
}
