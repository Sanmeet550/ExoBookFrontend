import { useState, useEffect, useCallback, useMemo } from 'react';
import useRecordRoute from '../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../context/NotificationContext';
import { useCompany } from '../../context/CompanyContext';
import { DynamicListView, DynamicKanbanView, ViewSwitcher } from '../common';
import SaleOrderFormView, { SALE_STATE_LABELS } from './SaleOrderFormView';
import { saleOrderService } from '../../services/resources/saleOrderService';
import { currencyService } from '../../services/resources/currencyService';

/**
 * SaleOrder Component
 *
 * The list and the board load one page (one column) at a time from the server
 * (POST /records/sales_order/search: filters, sorting, grouping and totals run there).
 * Forms and actions use the FastAPI sales endpoints:
 * - GET /sales/view/{id}
 * - POST /sales/create
 * - PATCH /sales/update/{id}
 * - DELETE /sales/delete/{id}
 */
export const saleOrderConfig = {
  title: 'Sale Orders',
  subtitle: 'Manage and track customer sales orders, quotation statuses, order lines, and fulfillment',
  primaryKey: 'id',
  createButtonText: 'New Sale Order',
  registryModel: 'sales_order',
  columns: [
    { field: 'id', headerName: 'Order ID', width: 110, sortable: true },
    { field: 'name', headerName: 'Order Number', width: 150, sortable: true },
    { field: 'customer_name', headerName: 'Customer / Partner', flex: 1, sortable: false },
    { field: 'validity_date', headerName: 'Order Date', width: 130, sortable: true },
    { field: 'state_label', headerName: 'Status', width: 130, sortable: true },
    // amount_total is computed from the lines on the server: shown, not sortable
    { field: 'totalAmount', headerName: 'Total Amount', width: 140, sortable: false, type: 'currency' },
  ],
  searchGroupBys: ['state', 'partner_id', 'user_id', 'validity_date', 'date_order', 'company_id'],

  // Kanban View Configuration
  kanban: {
    defaultGroupField: 'state',
    groupingOptions: [
      {
        field: 'state',
        label: 'Status',
        columns: [
          { value: 'draft', label: 'Quotation', color: '#3B82F6' },
          { value: 'sent', label: 'Quotation Sent', color: '#EAB308' },
          { value: 'sale', label: 'Sales Order', color: 'var(--success-text)' },
          { value: 'done', label: 'Locked', color: 'var(--text-body)' },
          { value: 'cancel', label: 'Cancelled', color: 'var(--text-muted)' },
        ],
      },
    ],
    kanbanCard: {
      titleField: 'name',
      subtitleField: 'customer_name',
      // no monetaryField: the board's column totals are sums of a stored column on the server, and the
      // order total is computed from the lines; the card still shows it (the 'currency' column).
      dateField: 'validity_date',
      extraFields: [
        { name: 'id', label: 'Order ID' },
      ],
    },
  },
};

export default function SaleOrder() {
  const { activeCompanyId } = useCompany();
  const [data, setData] = useState([]); // the records on screen (record navigation in the form)
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'kanban' | 'form'
  const [selectedRecord, setSelectedRecord] = useState(null);
  const notify = useNotify();

  // The orders load page by page from the server; this screen keeps the currency symbols (a small table).
  const [currencySymbols, setCurrencySymbols] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    currencyService.getAll()
      .then((rows) => setCurrencySymbols(Object.fromEntries((Array.isArray(rows) ? rows : [])
        .filter((c) => c && c.id).map((c) => [c.id, c.symbol || c.name]))))
      .catch(() => {});
  }, []);

  /** A server row shaped for the columns and cards. */
  const mapRecord = useCallback((r) => ({
    ...r,
    name: r.name || `SO-${1000 + r.id}`,
    customer_name: r.partner_id__display || (r.partner_id ? `Partner #${r.partner_id}` : '—'),
    totalAmount: r.amount_total ?? 0,
    currency_symbol: currencySymbols[r.currency_id] || r.currency_id__display || '',
    validity_date: r.validity_date || '—',
    state_label: SALE_STATE_LABELS[r.state] || r.state || '—',
  }), [currencySymbols]);

  const server = useMemo(() => ({
    model: 'sales_order',
    mapRecord,
    sortFields: { state_label: 'state' },
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [mapRecord, reloadKey, activeCompanyId]);

  const handleOpenForm = async (record = null) => {
    if (record && record.id) {
      try {
        setLoading(true);
        const detailed = await saleOrderService.getById(record.id);
        setSelectedRecord(detailed || record);
      } catch (err) {
        console.error('Failed to fetch detailed sale order:', err);
        setSelectedRecord(record);
      } finally {
        setLoading(false);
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

  const handleSave = async (orderPayload) => {
    const pKey = saleOrderConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const savedRecord = isExisting
      ? await saleOrderService.update(selectedRecord[pKey], orderPayload)
      : await saleOrderService.create(orderPayload);

    refresh();
    notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
    // Stay on the form: a created order continues as an existing one (its id goes into the URL).
    const nextRecord = savedRecordOf(savedRecord, orderPayload, selectedRecord, pKey);
    if (nextRecord) setSelectedRecord(nextRecord);
    else handleBackToList();
  };

  const handleStateChange = async (state, message) => {
    const saved = await saleOrderService.setState(selectedRecord.id, state);
    setSelectedRecord(saved);
    refresh();
    notify.success(message);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this sales order?')) return;
    try {
      await saleOrderService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      console.error('Failed to delete sales order:', err);
      setListError(err.message || 'Failed to delete sales order.');
    }
  };

  /** Moving a card changes the status (the server checks the workflow and the user's rights). */
  const handleRecordMove = async (record, targetValue) => {
    await saleOrderService.setState(record[saleOrderConfig.primaryKey], targetValue);
    refresh(); // the board reloads its columns (counts) from the server
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same order.
  // An order opened by its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord, data, loading, onOpen: handleOpenForm, onClose: handleBackToList,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

  const breadcrumbs = [
    { label: 'Sale Order', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `SO-${selectedRecord[saleOrderConfig.primaryKey]}`) : 'New Sale Order',
    });
  }

  // Render Full-Page FormView on row click or create
  if (viewMode === 'form') {
    return (
      <SaleOrderFormView
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        onSave={handleSave}
        onStateChange={handleStateChange}
        onBack={handleBackToList}
      />
    );
  }

  // View Switcher control
  const viewSwitchControl = (
    <ViewSwitcher
      currentView={viewMode}
      onViewChange={(newMode) => setViewMode(newMode)}
    />
  );

  // Render Kanban View
  if (viewMode === 'kanban') {
    return (
      <DynamicKanbanView
        config={saleOrderConfig}
        data={data}
        server={server}
        onRowsChange={setData}
        loading={loading}
        error={listError}
        onCardClick={(rec) => handleOpenForm(rec)}
        onCreateClick={(defaults) => handleOpenForm(defaults ? { ...defaults } : null)}
        onRecordMove={handleRecordMove}
        breadcrumbs={breadcrumbs}
        viewSwitchControl={viewSwitchControl}
      />
    );
  }

  // Render ListView
  return (
    <DynamicListView
      config={saleOrderConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={loading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onEditClick={(rec) => handleOpenForm(rec)}
      onDeleteClick={handleDelete}
      onRefresh={refresh}
      breadcrumbs={breadcrumbs}
      viewSwitchControl={viewSwitchControl}
    />
  );
}
