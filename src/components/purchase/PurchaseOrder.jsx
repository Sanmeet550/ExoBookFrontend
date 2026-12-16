import { useState, useEffect, useCallback, useMemo } from 'react';
import useRecordRoute from '../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../context/NotificationContext';
import { useCompany } from '../../context/CompanyContext';
import { DynamicListView } from '../common';
import PurchaseOrderFormView, { STATE_LABELS } from './PurchaseOrderFormView';
import { purchaseOrderService } from '../../services/resources/purchaseOrderService';
import { currencyService } from '../../services/resources/currencyService';

/**
 * Purchase > Purchase Orders (backend: api/purchase.py).
 *
 * List of requests for quotation and purchase orders; the form has the order lines, the workflow
 * (Confirm Order, Cancel, Set to Draft) and the chatter: emails to the vendor and internal notes.
 * The list loads one page at a time from the server (POST /records/purchase_order/search).
 */
export const purchaseOrderConfig = {
  title: 'Purchase Orders',
  subtitle: 'Requests for quotation and purchase orders to your vendors',
  primaryKey: 'id',
  createButtonText: 'New RFQ',
  registryModel: 'purchase_order',
  defaultOrderBy: 'id',
  defaultOrder: 'desc',
  columns: [
    { field: 'name', headerName: 'Reference', width: 120, sortable: true },
    { field: 'vendor_name', headerName: 'Vendor', flex: 1, sortable: false },
    { field: 'reference', headerName: 'Vendor Reference', width: 150 },
    { field: 'quotation_date', headerName: 'Order Date', width: 120, sortable: true },
    { field: 'expected_arrival', headerName: 'Expected Arrival', width: 140, sortable: true },
    // computed from the lines on the server: shown, not sortable
    { field: 'amount_untaxed', headerName: 'Total', width: 120, sortable: false, type: 'currency' },
    {
      field: 'state_label', headerName: 'Status', width: 140, type: 'chip',
      chipColors: { 'Request for Quotation': 'info', 'Purchase Order': 'success', Cancelled: 'default' },
    },
  ],
  searchGroupBys: ['state', 'partner_id', 'quotation_date', 'expected_arrival', 'receipt_status', 'billing_status'],
};

export default function PurchaseOrder() {
  const [data, setData] = useState([]); // the records on screen (record navigation in the form)
  const loading = false; // the list shows its own loading state (server mode)
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const notify = useNotify();
  const { activeCompanyId } = useCompany();

  // The orders load page by page from the server; this screen keeps the currency symbols (a small table).
  const [symbols, setSymbols] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    currencyService.getAll()
      .then((rows) => setSymbols(Object.fromEntries((Array.isArray(rows) ? rows : []).map((c) => [c.id, c.symbol]))))
      .catch(() => {});
  }, []);

  const mapRecord = useCallback((r) => ({
    ...r,
    vendor_name: r.partner_id__display || (r.partner_id ? `Partner #${r.partner_id}` : '—'),
    state_label: STATE_LABELS[r.state] || r.state,
    currency_symbol: symbols[r.currency_id] || '', // the Total column shows the order's own currency
  }), [symbols]);

  const server = useMemo(() => ({
    model: 'purchase_order',
    mapRecord,
    sortFields: { state_label: 'state' },
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [mapRecord, reloadKey, activeCompanyId]);

  const handleOpenForm = async (record = null) => {
    if (record?.id) {
      try {
        setSelectedRecord(await purchaseOrderService.getById(record.id));
      } catch {
        setSelectedRecord(record);
      }
    } else {
      setSelectedRecord(null);
    }
    setViewMode('form');
  };

  const handleBackToList = () => {
    setSelectedRecord(null);
    setViewMode('list');
  };

  /** Saves header and lines together; throws so the form keeps its changes on error. */
  const handleSave = async (payload) => {
    const isExisting = Boolean(selectedRecord?.id);
    const saved = isExisting
      ? await purchaseOrderService.update(selectedRecord.id, payload)
      : await purchaseOrderService.create(payload);
    refresh();
    notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
    const next = savedRecordOf(saved, payload, selectedRecord);
    if (next) setSelectedRecord(next);
    else handleBackToList();
  };

  const handleStateChange = async (state, message) => {
    const saved = await purchaseOrderService.setState(selectedRecord.id, state);
    setSelectedRecord(saved);
    refresh();
    notify.success(message);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this purchase order? Its emails stay in the Email Logs.')) return;
    try {
      await purchaseOrderService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete the purchase order.');
    }
  };

  // An order opened by its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord, data, loading, onOpen: handleOpenForm, onClose: handleBackToList,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

  if (viewMode === 'form') {
    return (
      <PurchaseOrderFormView
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={handleOpenForm}
        onNew={() => handleOpenForm(null)}
        onSave={handleSave}
        onStateChange={handleStateChange}
        onBack={handleBackToList}
      />
    );
  }
  return (
    <DynamicListView
      config={purchaseOrderConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={loading}
      error={listError}
      onRowClick={handleOpenForm}
      onCreateClick={() => handleOpenForm(null)}
      onEditClick={handleOpenForm}
      onDeleteClick={handleDelete}
      onRefresh={refresh}
      breadcrumbs={[{ label: 'Purchase' }, { label: 'Purchase Orders' }]}
    />
  );
}
