import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Button, CircularProgress } from '@mui/material';
import { DeleteForeverOutlined, DeleteOutline } from '@mui/icons-material';
import { DynamicFormView, DynamicListView } from '../common';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { scrapService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import { SCRAP_STATES, actionSx, fmtQty, useStockLookups } from './stockShared';

/**
 * Inventory > Scrap: goods taken out of stock as damaged / lost (backend: /stock/scrap/*). A scrap needs a
 * reason or a note and enough stock; once done it is never edited (it is part of the stock history).
 */
const listConfig = {
  title: 'Scrap',
  registryModel: 'stock_scrap',
  subtitle: 'Damaged or lost goods taken out of stock',
  primaryKey: 'id',
  createButtonText: 'New Scrap',
  columns: [
    { field: 'name', headerName: 'Reference', width: 140, sortable: true },
    { field: 'date_label', headerName: 'Date', width: 140, sortable: true },
    { field: 'product_name', headerName: 'Product', flex: 1.4, sortable: true },
    { field: 'qty_label', headerName: 'Quantity', width: 110 },
    { field: 'location_name', headerName: 'From', flex: 1 },
    { field: 'reason_name', headerName: 'Reason', flex: 1 },
    { field: 'origin', headerName: 'Source Document', width: 130 },
    { field: 'state_label', headerName: 'Status', width: 100, type: 'chip', chipColors: { Draft: 'default', Done: 'success' } },
  ],
};

export default function Scrap() {
  const notify = useNotify();
  const { can } = useAuth();
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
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
      setRows(await scrapService.getAll());
    } catch (err) {
      setListError(err.message || 'Failed to load scrap.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const data = rows.map((s) => ({
    ...s,
    date_label: formatDateTime(s.date_done || s.created_at),
    product_name: lookups.name.product(s.product_id),
    qty_label: `${fmtQty(s.scrap_qty)} ${lookups.name.uom(s.product_uom_id)}`,
    location_name: lookups.name.location(s.location_id),
    reason_name: lookups.name.reason(s.reason_id),
    state_label: SCRAP_STATES[s.state] || s.state,
  }));

  const isExisting = Boolean(selected?.id);
  const formConfig = useMemo(() => {
    const ro = isExisting;
    const lots = (lookups.lots || []).map((l) => ({ value: l.id, label: `${l.name} (${lookups.name.product(l.product_id)})` }));
    return {
      title: 'Scrap Orders', // the form shows "New Scrap Order"
      registryModel: 'stock_scrap',
      primaryKey: 'id',
      formFields: [
        { name: 'product_id', label: 'Product', type: 'selection', options: lookups.options.products, searchable: true, required: true, readOnly: ro, cols: 2 },
        { name: 'scrap_qty', label: 'Quantity', type: 'text', required: true, readOnly: ro, cols: 4 },
        { name: 'product_uom_id', label: 'Unit (empty: the product’s)', type: 'selection', options: lookups.options.uoms, readOnly: ro, cols: 4 },
        { name: 'location_id', label: 'Source Location', type: 'selection', options: lookups.options.internalLocations, searchable: true, required: true, readOnly: ro, cols: 2 },
        { name: 'lot_id', label: 'Lot / Serial Number', type: 'selection', options: lots, searchable: true, readOnly: ro, cols: 2 },
        { name: 'reason_id', label: 'Reason', type: 'selection', options: lookups.options.reasons('scrap'), readOnly: ro, cols: 2 },
        { name: 'origin', label: 'Source Document', type: 'text', readOnly: ro, cols: 2 },
        { name: 'accounting_date', label: 'Accounting Date', type: 'date', readOnly: ro, cols: 4 },
        ...(ro ? [{ name: 'name', label: 'Reference', type: 'text', readOnly: true, cols: 4 },
          { name: 'state', label: 'Status', type: 'selection', readOnly: true, cols: 4,
          options: Object.entries(SCRAP_STATES).map(([value, label]) => ({ value, label })) }]
          : [{ name: 'validate_now', label: 'Scrap now (otherwise keep a draft)', type: 'boolean', default: true, cols: 4 }]),
        { name: 'note', label: 'Note', type: 'textarea', rows: 2, readOnly: ro, cols: 1 },
      ],
    };
  }, [lookups, isExisting]);

  const open = (row) => {
    setSelected(row ? { ...row, scrap_qty: fmtQty(row.scrap_qty).replace(/,/g, '') } : null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('form');
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    loadData();
  };
  useRecordRoute({ viewMode, selectedRecord: selected, data, loading, onOpen: open, onClose: close });

  const handleSave = async (form) => {
    if (isExisting) return;
    setSaving(true);
    setFormError(null);
    setFieldErrors({});
    const id = (value) => (value ? Number(value) : null);
    try {
      const saved = await scrapService.create({
        product_id: id(form.product_id), scrap_qty: String(form.scrap_qty || '').trim(), product_uom_id: id(form.product_uom_id),
        location_id: id(form.location_id), lot_id: id(form.lot_id), reason_id: id(form.reason_id),
        origin: form.origin?.trim() || null, note: form.note?.trim() || null, accounting_date: form.accounting_date || null,
        validate_now: form.validate_now !== false,
      });
      notify.success(saved.state === 'done' ? `${saved.name}: goods scrapped.` : `${saved.name} saved as a draft.`);
      setRows((prev) => [saved, ...prev]);
      open(saved);
    } catch (err) {
      setFormError(err.message || 'The scrap could not be saved.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const validate = async () => {
    setSaving(true);
    try {
      const saved = await scrapService.validate(selected.id);
      notify.success('Goods scrapped.');
      setRows((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
      open(saved);
    } catch (err) {
      setFormError(err.message || 'The scrap could not be validated.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (scrapId) => {
    if (!window.confirm('Delete this draft scrap?')) return;
    try {
      await scrapService.delete(scrapId);
      notify.success('Scrap deleted.');
      close();
    } catch (err) {
      setFormError(err.message || 'The scrap could not be deleted.');
      setListError(err.message || 'The scrap could not be deleted.');
    }
  };

  if (viewMode === 'form' && lookups.ready) {
    return (
      <DynamicFormView
        key={`${selected?.id || 'new'}-${selected?.state || ''}`}
        config={formConfig}
        initialData={selected}
        records={data}
        onNavigateRecord={open}
        onNew={() => open(null)}
        loading={saving}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={close}
        statusBarSlot={isExisting && selected.state === 'draft' ? (
          <Box sx={{ display: 'flex', gap: 0.75 }}>
            {can('stock_scrap', 'validate') && (
              <Button size="small" variant="contained" sx={actionSx} disabled={saving} onClick={validate}
                startIcon={saving ? <CircularProgress size={12} /> : <DeleteForeverOutlined sx={{ fontSize: 15 }} />}>
                Validate
              </Button>
            )}
            {can('stock_scrap', 'delete') && (
              <Button size="small" color="error" sx={actionSx} onClick={() => remove(selected.id)}
                startIcon={<DeleteOutline sx={{ fontSize: 15 }} />}>
                Delete
              </Button>
            )}
          </Box>
        ) : null}
      />
    );
  }

  return (
    <DynamicListView
      config={listConfig}
      data={data}
      loading={loading || !lookups.ready}
      error={listError}
      onRowClick={open}
      onCreateClick={() => open(null)}
      onRefresh={loadData}
      breadcrumbs={[{ label: 'Inventory' }, { label: 'Scrap' }]}
    />
  );
}
