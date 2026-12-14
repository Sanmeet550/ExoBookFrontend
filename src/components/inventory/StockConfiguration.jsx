import { useCallback, useEffect, useMemo, useState } from 'react';
import { DynamicFormView, DynamicListView } from '../common';
import useRecordRoute from '../../navigation/useRecordRoute';
import { MESSAGES, useNotify } from '../../context/NotificationContext';
import { useCompany } from '../../context/CompanyContext';
import { lotService, pickingTypeService, stockReasonService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import { PICKING_CODES, RESERVATION_METHODS, clearStockLookups, useStockLookups } from './stockShared';

/**
 * Inventory > Configuration: Lots / Serial Numbers, Operation Types and Adjustment / Scrap Reasons.
 * One small list + form screen each (backend: /stock/lot/*, /stock/picking-type/*, /stock/reason/*).
 * SimpleScreen is shared with Accounting > Configuration (section, afterChange; no `update`: records are read-only).
 */
export function SimpleScreen({
  title, breadcrumb, listConfig, formConfig, load, decorate, toPayload, create, update, remove,
  section = 'Inventory', afterChange = clearStockLookups,
}) {
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      setRows(await load());
    } catch (err) {
      setListError(err.message || `Failed to load ${title.toLowerCase()}.`);
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, load]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const data = rows.map(decorate);
  const open = (row) => {
    setSelected(row || null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('form');
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
  };
  useRecordRoute({ viewMode, selectedRecord: selected, data, loading, onOpen: open, onClose: close });

  const handleSave = async (form) => {
    setSaving(true);
    setFormError(null);
    setFieldErrors({});
    const existing = Boolean(selected?.id);
    if (existing && !update) {
      setSaving(false);
      return;
    }
    try {
      const saved = existing ? await update(selected.id, toPayload(form, true)) : await create(toPayload(form, false));
      afterChange();
      notify.success(existing ? MESSAGES.updated : MESSAGES.created);
      setRows((prev) => (prev.some((r) => r.id === saved.id) ? prev.map((r) => (r.id === saved.id ? saved : r)) : [...prev, saved]));
      setSelected(decorate(saved));
    } catch (err) {
      setFormError(err.message || 'Could not save.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = remove ? async (id) => {
    if (!window.confirm('Delete this record?')) return;
    try {
      await remove(id);
      afterChange();
      notify.success(MESSAGES.deleted);
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setListError(err.message || 'Could not delete.');
    }
  } : undefined;

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        key={selected?.id || 'new'}
        config={formConfig(Boolean(selected?.id))}
        initialData={selected}
        records={data}
        onNavigateRecord={open}
        onNew={create ? () => open(null) : undefined}
        loading={saving}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={close}
      />
    );
  }
  return (
    <DynamicListView
      config={listConfig}
      data={data}
      loading={loading}
      error={listError}
      onRowClick={open}
      onCreateClick={create ? () => open(null) : undefined}
      onDeleteClick={handleDelete}
      onRefresh={loadData}
      breadcrumbs={[{ label: section }, { label: breadcrumb }]}
    />
  );
}

// ---------------------------------------------------------------- lots / serial numbers
export function Lots() {
  const lookups = useStockLookups();
  const load = useCallback(() => lotService.getAll(), []);
  const products = useMemo(() => (lookups.products || [])
    .filter((p) => p.tracking && p.tracking !== 'none')
    .map((p) => ({ value: p.id, label: lookups.name.product(p.id) })), [lookups]);
  return (
    <SimpleScreen
      title="Lots / Serial Numbers"
      breadcrumb="Lots / Serial Numbers"
      load={load}
      listConfig={{
        title: 'Lots / Serial Numbers', registryModel: 'stock_lot', primaryKey: 'id', createButtonText: 'New Lot',
        subtitle: 'Lots and serial numbers of tracked products',
        columns: [
          { field: 'name', headerName: 'Lot / Serial Number', flex: 1, sortable: true },
          { field: 'product_name', headerName: 'Product', flex: 1.4, sortable: true },
          { field: 'ref', headerName: 'Internal Reference', width: 150 },
          { field: 'expiration_label', headerName: 'Expiration Date', width: 140, sortable: true },
          { field: 'created_label', headerName: 'Created On', width: 140, sortable: true },
        ],
      }}
      formConfig={(existing) => ({
        title: 'Lots / Serial Numbers', registryModel: 'stock_lot', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Lot / Serial Number', type: 'text', required: true, readOnly: existing, cols: 2 },
          { name: 'product_id', label: 'Product', type: 'selection', options: products, searchable: true, required: true, readOnly: existing, cols: 2 },
          { name: 'ref', label: 'Internal Reference', type: 'text', cols: 2 },
          { name: 'expiration_date', label: 'Expiration Date', type: 'date', cols: 2 },
          { name: 'note', label: 'Note', type: 'textarea', rows: 2, cols: 1 },
        ],
      })}
      decorate={(l) => ({
        ...l,
        product_name: lookups.name.product(l.product_id),
        expiration_label: l.expiration_date ? formatDateTime(l.expiration_date) : '',
        created_label: formatDateTime(l.created_at),
        expiration_date: l.expiration_date ? String(l.expiration_date).slice(0, 10) : '',
      })}
      toPayload={(form, existing) => {
        const common = {
          ref: form.ref?.trim() || null,
          expiration_date: form.expiration_date ? `${form.expiration_date}T00:00:00` : null,
          note: form.note?.trim() || null,
        };
        return existing ? common : { ...common, name: form.name?.trim(), product_id: Number(form.product_id) };
      }}
      create={lotService.create}
      update={lotService.update}
    />
  );
}

// ---------------------------------------------------------------- reasons
const APPLIES_TO = [
  { value: 'both', label: 'Adjustments and Scrap' }, { value: 'adjustment', label: 'Inventory Adjustments' },
  { value: 'scrap', label: 'Scrap' },
];

export function StockReasons() {
  const load = useCallback(() => stockReasonService.getAll(), []);
  return (
    <SimpleScreen
      title="Reasons"
      breadcrumb="Adjustment / Scrap Reasons"
      load={load}
      listConfig={{
        title: 'Adjustment / Scrap Reasons', registryModel: 'stock_adjustment_reason', primaryKey: 'id',
        createButtonText: 'New Reason', subtitle: 'Why stock was corrected or scrapped',
        columns: [
          { field: 'name', headerName: 'Reason', flex: 1, sortable: true },
          { field: 'code', headerName: 'Code', width: 110, sortable: true },
          { field: 'applies_label', headerName: 'Used For', width: 190 },
          { field: 'requires_note', headerName: 'Note Required', width: 120, type: 'boolean' },
          { field: 'active', headerName: 'Active', width: 80, type: 'boolean' },
        ],
      }}
      formConfig={() => ({
        title: 'Reasons', registryModel: 'stock_adjustment_reason', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Reason', type: 'text', required: true, cols: 2 },
          { name: 'code', label: 'Code', type: 'text', cols: 4 },
          { name: 'applies_to', label: 'Used For', type: 'selection', options: APPLIES_TO, default: 'both', cols: 4 },
          { name: 'requires_note', label: 'A note is required', type: 'boolean', cols: 4 },
        ],
      })}
      decorate={(r) => ({ ...r, applies_label: APPLIES_TO.find((a) => a.value === r.applies_to)?.label || r.applies_to })}
      toPayload={(form) => ({
        name: form.name?.trim(), code: form.code?.trim() || null, applies_to: form.applies_to || 'both',
        requires_note: Boolean(form.requires_note),
      })}
      create={stockReasonService.create}
      update={stockReasonService.update}
      remove={stockReasonService.delete}
    />
  );
}

// ---------------------------------------------------------------- operation types
export function OperationTypes() {
  const lookups = useStockLookups();
  const load = useCallback(() => pickingTypeService.list(), []);
  return (
    <SimpleScreen
      title="Operation Types"
      breadcrumb="Operation Types"
      load={load}
      listConfig={{
        title: 'Operation Types', registryModel: 'stock_picking_type', primaryKey: 'id', readOnly: true,
        subtitle: 'Created with each warehouse and its routes',
        columns: [
          { field: 'name', headerName: 'Operation Type', flex: 1, sortable: true },
          { field: 'warehouse_name', headerName: 'Warehouse', flex: 1, sortable: true },
          { field: 'code_label', headerName: 'Type', width: 110 },
          { field: 'sequence_code', headerName: 'Code', width: 90 },
          { field: 'source_name', headerName: 'Default Source', flex: 1 },
          { field: 'dest_name', headerName: 'Default Destination', flex: 1 },
          { field: 'reservation_label', headerName: 'Reservation', width: 160 },
        ],
      }}
      formConfig={() => ({
        title: 'Operation Types', registryModel: 'stock_picking_type', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Operation Type', type: 'text', required: true, cols: 2 },
          { name: 'warehouse_name', label: 'Warehouse', type: 'text', readOnly: true, cols: 4 },
          { name: 'code_label', label: 'Type of Operation', type: 'text', readOnly: true, cols: 4 },
          { name: 'default_location_src_id', label: 'Default Source Location', type: 'selection', options: lookups.options.locations, searchable: true, cols: 2 },
          { name: 'default_location_dest_id', label: 'Default Destination Location', type: 'selection', options: lookups.options.locations, searchable: true, cols: 2 },
          {
            name: 'reservation_method', label: 'Reserve Stock', type: 'selection', options: RESERVATION_METHODS, cols: 2,
            helperText: 'Empty: the inventory setting',
          },
        ],
      })}
      decorate={(t) => ({
        ...t,
        warehouse_name: lookups.name.warehouse(t.warehouse_id),
        code_label: PICKING_CODES[t.code] || t.code,
        source_name: lookups.name.location(t.default_location_src_id),
        dest_name: lookups.name.location(t.default_location_dest_id),
        reservation_label: RESERVATION_METHODS.find((m) => m.value === t.reservation_method)?.label || 'Inventory setting',
      })}
      toPayload={(form) => ({
        name: form.name?.trim(),
        reservation_method: form.reservation_method || null,
        // Default locations are required by transfers: left out (kept) when cleared.
        ...(form.default_location_src_id ? { default_location_src_id: Number(form.default_location_src_id) } : {}),
        ...(form.default_location_dest_id ? { default_location_dest_id: Number(form.default_location_dest_id) } : {}),
      })}
      update={pickingTypeService.update}
    />
  );
}
