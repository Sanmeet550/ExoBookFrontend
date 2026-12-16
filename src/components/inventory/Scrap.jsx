import { useCallback, useMemo, useState } from 'react';
import { Box, Button, CircularProgress } from '@mui/material';
import { DeleteForeverOutlined, DeleteOutline } from '@mui/icons-material';
import { DynamicFormView, DynamicListView } from '../common';
import useRecordRoute from '../../navigation/useRecordRoute';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { scrapService } from '../../services/resources/stockService';
import { formatDateTime } from '../../utils/dateTime';
import { SCRAP_STATES, actionSx, fmtQty, stockDomains } from './stockShared';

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
    { field: 'product_name', headerName: 'Product', flex: 1.4 },
    { field: 'qty_label', headerName: 'Quantity', width: 110 },
    { field: 'location_name', headerName: 'From', flex: 1 },
    { field: 'reason_name', headerName: 'Reason', flex: 1 },
    { field: 'origin', headerName: 'Source Document', width: 130 },
    { field: 'state_label', headerName: 'Status', width: 100, type: 'chip', chipColors: { Draft: 'default', Done: 'success' } },
  ],
};
const SORT_FIELDS = { date_label: 'date_done', state_label: 'state' };

/** A server row shaped for the columns (names of the related records come with it). */
const mapRecord = (s) => ({
  ...s,
  date_label: formatDateTime(s.date_done || s.created_at),
  product_name: s.product_id__display || '',
  qty_label: `${fmtQty(s.scrap_qty)} ${s.product_uom_id__display || ''}`.trim(),
  location_name: s.location_id__display || '',
  reason_name: s.reason_id__display || '',
  state_label: SCRAP_STATES[s.state] || s.state,
});

export default function Scrap() {
  const notify = useNotify();
  const { can } = useAuth();
  const { activeCompanyId } = useCompany();
  const [data, setData] = useState([]);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selected, setSelected] = useState(null);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  const server = useMemo(() => ({
    model: 'stock_scrap',
    mapRecord,
    sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [reloadKey, activeCompanyId]);

  const isExisting = Boolean(selected?.id);
  const formConfig = useMemo(() => {
    const ro = isExisting;
    // Dropdowns search the server as you type (relation.model); relation.domain narrows the choices.
    const many2one = (model, domain) => ({ type: 'many2one', relation: { model, ...(domain ? { domain } : {}) } });
    return {
      title: 'Scrap Orders', // the form shows "New Scrap Order"
      registryModel: 'stock_scrap',
      primaryKey: 'id',
      formFields: [
        { name: 'product_id', label: 'Product', ...many2one('product', stockDomains.products), required: true, readOnly: ro, cols: 2 },
        { name: 'scrap_qty', label: 'Quantity', type: 'text', required: true, readOnly: ro, cols: 4 },
        { name: 'product_uom_id', label: 'Unit (empty: the product’s)', ...many2one('uom'), readOnly: ro, cols: 4 },
        { name: 'location_id', label: 'Source Location', ...many2one('location', stockDomains.internalLocations), required: true, readOnly: ro, cols: 2 },
        // the lots of the chosen product
        { name: 'lot_id', label: 'Lot / Serial Number', ...many2one('stock_lot'), depends_on: { field: 'product_id' }, readOnly: ro, cols: 2 },
        { name: 'reason_id', label: 'Reason', ...many2one('stock_adjustment_reason', stockDomains.reasons('scrap')), readOnly: ro, cols: 2 },
        { name: 'origin', label: 'Source Document', type: 'text', readOnly: ro, cols: 2 },
        { name: 'accounting_date', label: 'Accounting Date', type: 'date', readOnly: ro, cols: 4 },
        ...(ro ? [{ name: 'name', label: 'Reference', type: 'text', readOnly: true, cols: 4 },
          { name: 'state', label: 'Status', type: 'selection', readOnly: true, cols: 4,
          options: Object.entries(SCRAP_STATES).map(([value, label]) => ({ value, label })) }]
          : [{ name: 'validate_now', label: 'Scrap now (otherwise keep a draft)', type: 'boolean', default: true, cols: 4 }]),
        { name: 'note', label: 'Note', type: 'textarea', rows: 2, readOnly: ro, cols: 1 },
      ],
    };
  }, [isExisting]);

  const open = (row) => {
    setSelected(row ? { ...row, scrap_qty: fmtQty(row.scrap_qty).replace(/,/g, '') } : null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('form');
  };
  const close = () => {
    setSelected(null);
    setViewMode('list');
    refresh();
  };
  /** A scrap opened by its URL may not be on the page loaded: load it by id. */
  const openById = async (row) => {
    if (!row || data.some((item) => item.id === row.id)) {
      open(row && (data.find((item) => item.id === row.id) || row));
      return;
    }
    try {
      open(mapRecord(await scrapService.getById(row.id)));
    } catch (err) {
      setListError(err.message || 'The scrap could not be opened.');
    }
  };
  useRecordRoute({
    viewMode, selectedRecord: selected, data, onOpen: openById, onClose: close,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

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
      refresh();
      open(mapRecord(saved));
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
      refresh();
      open(mapRecord(saved));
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

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        key={`${selected?.id || 'new'}-${selected?.state || ''}`}
        config={formConfig}
        initialData={selected}
        records={data}
        onNavigateRecord={openById}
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
      server={server}
      onRowsChange={setData}
      error={listError}
      onRowClick={open}
      onCreateClick={() => open(null)}
      onRefresh={refresh}
      breadcrumbs={[{ label: 'Inventory' }, { label: 'Scrap' }]}
    />
  );
}
