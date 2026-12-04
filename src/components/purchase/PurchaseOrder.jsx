import { useState, useEffect, useCallback } from 'react';
import useRecordRoute from '../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../context/NotificationContext';
import { useCompany } from '../../context/CompanyContext';
import { DynamicListView } from '../common';
import PurchaseOrderFormView, { STATE_LABELS } from './PurchaseOrderFormView';
import { purchaseOrderService } from '../../services/resources/purchaseOrderService';
import { contactService } from '../../services/resources/contactService';
import { currencyService } from '../../services/resources/currencyService';

/**
 * Purchase > Purchase Orders (backend: api/purchase.py).
 *
 * List of requests for quotation and purchase orders; the form has the order lines, the workflow
 * (Confirm Order, Cancel, Set to Draft) and the chatter: emails to the vendor and internal notes.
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
    { field: 'vendor_name', headerName: 'Vendor', flex: 1, sortable: true },
    { field: 'reference', headerName: 'Vendor Reference', width: 150 },
    { field: 'quotation_date', headerName: 'Order Date', width: 120, sortable: true },
    { field: 'expected_arrival', headerName: 'Expected Arrival', width: 140, sortable: true },
    { field: 'amount_untaxed', headerName: 'Total', width: 120, sortable: true, type: 'currency' },
    {
      field: 'state_label', headerName: 'Status', width: 140, type: 'chip',
      chipColors: { 'Request for Quotation': 'info', 'Purchase Order': 'success', Cancelled: 'default' },
    },
  ],
};

export default function PurchaseOrder() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const notify = useNotify();
  const { activeCompanyId } = useCompany();

  const loadData = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const [records, partners, currencies] = await Promise.all([
        purchaseOrderService.getAll(),
        contactService.getAll().catch(() => []),
        currencyService.getAll().catch(() => []),
      ]);
      const names = Object.fromEntries((Array.isArray(partners) ? partners : []).map((p) => [p.id, p.name]));
      const symbols = Object.fromEntries((Array.isArray(currencies) ? currencies : []).map((c) => [c.id, c.symbol]));
      setData((Array.isArray(records) ? records : []).map((r) => ({
        ...r,
        vendor_name: names[r.partner_id] || (r.partner_id ? `Partner #${r.partner_id}` : '—'),
        state_label: STATE_LABELS[r.state] || r.state,
        currency_symbol: symbols[r.currency_id] || '', // the Total column shows the order's own currency
      })));
    } catch (err) {
      setListError(err.message || 'Failed to load purchase orders.');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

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
    await loadData();
    notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
    const next = savedRecordOf(saved, payload, selectedRecord);
    if (next) setSelectedRecord(next);
    else handleBackToList();
  };

  const handleStateChange = async (state, message) => {
    const saved = await purchaseOrderService.setState(selectedRecord.id, state);
    setSelectedRecord(saved);
    await loadData();
    notify.success(message);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this purchase order? Its emails stay in the Email Logs.')) return;
    try {
      await purchaseOrderService.delete(id);
      notify.success(MESSAGES.deleted);
      setData((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setListError(err.message || 'Failed to delete the purchase order.');
    }
  };

  useRecordRoute({ viewMode, selectedRecord, data, loading, onOpen: handleOpenForm, onClose: handleBackToList });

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
      loading={loading}
      error={listError}
      onRowClick={handleOpenForm}
      onCreateClick={() => handleOpenForm(null)}
      onEditClick={handleOpenForm}
      onDeleteClick={handleDelete}
      breadcrumbs={[{ label: 'Purchase' }, { label: 'Purchase Orders' }]}
    />
  );
}
