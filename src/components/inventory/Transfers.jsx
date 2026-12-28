import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Chip, CircularProgress } from '@mui/material';
import { DynamicListView } from '../common';
import { orderCrumbs, transferFilter } from '../../navigation/recordLinks';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { pickingService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import TransferForm from './TransferForm';
import {
  PICKING_CODES, PICKING_STATES, PICKING_STATE_COLORS, clearStockLookups, errorText, searchRecords, useStockLookups,
} from './stockShared';

/**
 * Inventory > Receipts / Deliveries / Internal Transfers / All Transfers: the transfers of one Operation Type
 * (`operation` = the operation type's code: incoming, outgoing, internal; none = all), including those created
 * from sales and purchase orders and the steps of multi-step routes. The list loads one page at a time from the
 * server (POST /records/stock_picking/search); the operation type is a filter on the types of that code.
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
// The operation type's code is not a column of the transfer: filter on the operation types of that code.
const byCode = (key, label, typeIds) => ({
  key, label, group: 'code',
  domain: { match: 'all', conditions: [{ field: 'picking_type_id', operator: 'in', value: typeIds }] },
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
const SORT_FIELDS = { type_name: 'picking_type_id', partner_name: 'partner_id', scheduled_label: 'scheduled_date', state_label: 'state' };

/** The list of one operation type: no Receipts / Deliveries / Internal filters there (the menu is the filter). */
const configFor = (operation, types) => {
  const op = OPERATIONS[operation];
  const idsOf = (code) => types.filter((t) => t.code === code).map((t) => t.id);
  if (!op) {
    return {
      ...transfersConfig,
      searchFilters: [
        ...transfersConfig.searchFilters,
        byCode('receipts', 'Receipts', idsOf('incoming')),
        byCode('deliveries', 'Deliveries', idsOf('outgoing')),
        byCode('internal', 'Internal', idsOf('internal')),
      ],
    };
  }
  return {
    ...transfersConfig,
    title: op.title,
    subtitle: op.subtitle,
    createButtonText: op.create,
  };
};

/** A server row shaped for the columns (names of the related records come with it). */
const mapRecord = (p) => ({
  ...p,
  type_name: p.picking_type_id__display || '',
  code_label: PICKING_CODES[p.picking_type_code] || '',
  location_name: p.location_id__display || '',
  location_dest_name: p.location_dest_id__display || '',
  partner_name: p.partner_id__display || '',
  scheduled_label: formatDateTime(p.scheduled_date),
  state_label: PICKING_STATES[p.state] || p.state,
});

export default function Transfers({ operation = null }) {
  const op = OPERATIONS[operation] || ALL;
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const [data, setData] = useState([]);
  const [types, setTypes] = useState(null); // [{ id, code }] of the company's operation types
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const [filter, setFilter] = useState(() => transferFilter.get());
  // The filter belongs to this visit: leaving the screen forgets it (a page refresh keeps it).
  useEffect(() => () => transferFilter.clear(), []);

  useEffect(() => {
    let alive = true;
    setTypes(null);
    searchRecords('stock_picking_type', [], { fields: ['id', 'code'] })
      .then((rows) => alive && setTypes(rows))
      .catch((err) => {
        if (!alive) return;
        setTypes([]);
        setListError(errorText(err, 'Failed to load the operation types.'));
      });
    return () => {
      alive = false;
    };
  }, [activeCompanyId]);

  const config = useMemo(() => configFor(operation, types || []), [operation, types]);
  const domain = useMemo(() => {
    // Opened from an order: all of the order's transfers (returns included); else the menu's Operation Type.
    if (filter?.sales_order_id) return [['sales_order_id', '=', Number(filter.sales_order_id)]];
    if (filter?.purchase_order_id) return [['purchase_order_id', '=', Number(filter.purchase_order_id)]];
    if (OPERATIONS[operation]) return [['picking_type_id', 'in', (types || []).filter((t) => t.code === operation).map((t) => t.id)]];
    return [];
  }, [filter, operation, types]);
  const server = useMemo(() => ({
    model: 'stock_picking',
    domain,
    mapRecord,
    sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [domain, reloadKey, activeCompanyId]);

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
    refresh();
  };

  // A transfer opened by its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord: selected, data, loading: types === null, onOpen: open, onClose: close,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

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
          refresh();
        }}
        onOpenPicking={(id) => open({ id })}
        onDeleted={close}
        onLookupsChanged={() => clearStockLookups(['lots'])}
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
            sx={{ fontSize: 'var(--font-sm)' }} />
        </Box>
      )}
      {types === null ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={24} /></Box>
      ) : (
        <DynamicListView
          config={config}
          data={data}
          server={server}
          onRowsChange={setData}
          error={listError}
          onRowClick={open}
          onCreateClick={() => open(null)}
          onRefresh={refresh}
          breadcrumbs={filter && orderCrumbs(filter).length
            ? [...orderCrumbs(filter), { label: op.menu || op.title }]
            : [{ label: 'Inventory' }, { label: op.menu || op.title }]}
        />
      )}
    </Box>
  );
}
