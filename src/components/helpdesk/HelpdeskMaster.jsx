import { useCallback, useMemo, useRef, useState } from 'react';
import { DynamicListView, DynamicFormView } from '../common';
import { relationCacheService } from '../../services/relationCacheService';
import useRecordRoute from '../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../context/NotificationContext';

/**
 * HelpdeskMaster
 *
 * Generic Configuration screen for a Helpdesk master (Teams, Stages, Priorities, ...).
 * Driven entirely by a definition from helpdeskConfig.js and rendered with the shared
 * DynamicListView (server mode: one page at a time from POST /records/<chatterModel>/search, search,
 * filters, sorting and grouping on the server) / DynamicFormView (the record is loaded by id).
 */
export default function HelpdeskMaster({ definition }) {
  const {
    title, singular, service, columns, fields, toRow, toPayload, draggable, refreshEndpoints = [], nameField = 'name',
    chatterModel, sortFields,
  } = definition;

  const config = useMemo(
    () => ({
      title,
      primaryKey: 'id',
      createButtonText: 'New',
      modelName: `helpdesk_${title}`,
      chatterModel,
      draggableRows: Boolean(draggable),
      defaultOrderBy: 'sequence',
      columns,
      formFields: fields,
    }),
    [title, draggable, columns, fields, chatterModel]
  );

  const [data, setData] = useState([]); // the records on screen (record navigation in the form)
  const [listError, setListError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();

  const server = useMemo(() => ({
    model: chatterModel,
    mapRecord: toRow,
    sortFields,
    reloadKey,
  }), [chatterModel, toRow, sortFields, reloadKey]);

  /** Dropdowns elsewhere cache this master; drop the cached copy after every change. */
  const afterChange = async () => {
    refreshEndpoints.forEach((endpoint) => relationCacheService.clear(endpoint));
    refresh();
  };

  // The form shows the record as the API returns it (the list rows only hold the list's columns).
  const openRequest = useRef(0);
  const openForm = async (record = null) => {
    const request = ++openRequest.current;
    setFormError(null);
    setFieldErrors({});
    if (!record?.id) {
      setSelectedRecord(record);
      setViewMode('form');
      return;
    }
    setFormLoading(true);
    try {
      const detailed = await service.getById(record.id);
      if (request !== openRequest.current) return;
      setSelectedRecord(toRow ? toRow(detailed) : detailed);
      setViewMode('form');
    } catch (err) {
      if (request !== openRequest.current) return;
      notify.error(err.message || `Failed to load the ${singular.toLowerCase()}.`);
      backToList();
    } finally {
      if (request === openRequest.current) setFormLoading(false);
    }
  };

  function backToList() {
    openRequest.current += 1;
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
  }

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});
    const isExisting = Boolean(selectedRecord?.id);
    try {
      const payload = toPayload(formData, isExisting);
      const response = isExisting
        ? await service.update(selectedRecord.id, payload)
        : await service.create(payload);
      await afterChange();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const saved = savedRecordOf(response, payload, selectedRecord);
      if (saved) setSelectedRecord(toRow ? toRow(saved) : saved);
      else backToList();
    } catch (err) {
      setFormError(err.message || `Failed to save the ${singular.toLowerCase()}.`);
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id, options = {}) => {
    if (!options?.skipConfirm && !window.confirm(`Are you sure you want to delete this ${singular.toLowerCase()}?`)) return;
    try {
      await service.delete(id);
      notify.success(MESSAGES.deleted);
      await afterChange();
    } catch (err) {
      setListError(err.message || `Failed to delete the ${singular.toLowerCase()}.`);
      throw err;
    }
  };

  /**
   * Persists a drag-and-drop reorder of the page on screen as new sequence values. The page's rows keep
   * the sequence numbers they already span (in the new order), so records on other pages keep their place;
   * when those numbers repeat, the page is numbered upwards from its smallest one.
   */
  const handleReorderRows = async (fromIndex, toIndex, currentList) => {
    if (fromIndex === toIndex || !Array.isArray(currentList)) return;
    const reordered = [...currentList];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    const current = currentList.map((item) => Number(item.sequence) || 0).sort((a, b) => a - b);
    const distinct = new Set(current).size === current.length;
    const resequenced = reordered.map((item, index) => ({
      ...item, sequence: distinct ? current[index] : current[0] + index,
    }));
    try {
      const changed = resequenced.filter((item) => currentList.find((c) => c.id === item.id)?.sequence !== item.sequence);
      await Promise.all(changed.map((item) => service.update(item.id, { sequence: item.sequence })));
    } catch (err) {
      setListError(err.message || 'Failed to update the order.');
    }
    await afterChange();
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record. A record opened by
  // its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord, data, onOpen: openForm, onClose: backToList,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || (/^\d+$/.test(id) ? { id: Number(id) } : null),
  });

  const breadcrumbs = [
    { label: 'Helpdesk' },
    { label: 'Configuration' },
    { label: title, onClick: viewMode === 'form' ? backToList : undefined },
  ];

  if (viewMode === 'form') {
    breadcrumbs.push({ label: selectedRecord ? selectedRecord[nameField] || `${singular} #${selectedRecord.id}` : `New ${singular}` });
    return (
      <DynamicFormView
        config={config}
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={openForm}
        onNew={() => openForm(null)}
        loading={formLoading}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={backToList}
      />
    );
  }

  return (
    <DynamicListView
      config={config}
      data={data}
      server={server}
      onRowsChange={setData}
      error={listError}
      onRowClick={openForm}
      onCreateClick={() => openForm(null)}
      onDeleteClick={handleDelete}
      onBulkArchive={async (ids) => {
        await Promise.all(ids.map((id) => service.update(id, { active: false })));
        notify.success(MESSAGES.archived);
      }}
      onRefresh={afterChange}
      onReorderRows={draggable ? handleReorderRows : undefined}
      breadcrumbs={breadcrumbs}
    />
  );
}
