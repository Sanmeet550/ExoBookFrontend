import { useCallback, useMemo, useRef, useState } from 'react';
import useRecordRoute from '../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';
import { DynamicListView, DynamicFormView } from '../common';
import { relationCacheService } from '../../services/relationCacheService';
import { LOOKUP_ENDPOINTS, SECURITY_SCREENS, securityServices } from './securityConfig';
import GroupForm from './GroupForm';

/**
 * Settings > Groups / Privileges / Access Rules (Odoo's security tables).
 * One screen for the three: list + form from securityConfig.js (`screen` is its key there); groups use GroupForm.
 * The list loads one page at a time from the server (search, filters, sorting and grouping run there); a record
 * is loaded by id when its form opens.
 */
export default function SecurityMaster({ screen }) {
  const config = SECURITY_SCREENS[screen];
  const service = securityServices[screen];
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
  const { refreshAccess } = useAuth();

  const server = useMemo(() => ({
    model: config.serverModel,
    mapRecord: config.mapRecord,
    sortFields: config.sortFields,
    reloadKey,
  }), [config, reloadKey]);

  const openRequest = useRef(0);
  const handleBackToList = () => {
    openRequest.current += 1;
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
  };
  // The form shows the record as the API returns it (a group with its access rules, ...).
  const handleOpenForm = async (record = null) => {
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
      setSelectedRecord(detailed);
      setViewMode('form');
    } catch (err) {
      if (request !== openRequest.current) return;
      notify.error(err.message || 'Failed to load the record.');
      handleBackToList();
    } finally {
      if (request === openRequest.current) setFormLoading(false);
    }
  };

  // Group / privilege names are cached for dropdowns; the signed-in user's own rights may change too.
  const afterChange = () => {
    Object.values(LOOKUP_ENDPOINTS).forEach((endpoint) => relationCacheService.clear(endpoint));
    refreshAccess();
    refresh();
  };

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});
    const isExisting = Boolean(selectedRecord?.id);
    const payload = config.toPayload(formData);
    try {
      const saved = isExisting ? await service.update(selectedRecord.id, payload) : await service.create(payload);
      afterChange();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      const nextRecord = savedRecordOf(saved, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(config.deleteConfirm)) return;
    try {
      await service.delete(id);
      afterChange();
      notify.success(MESSAGES.deleted);
    } catch (err) {
      setListError(err.message || 'Failed to delete.');
    }
  };

  // A record opened by its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord, data, onOpen: handleOpenForm, onClose: handleBackToList,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || (/^\d+$/.test(id) ? { id: Number(id) } : null),
  });

  if (viewMode === 'form' && screen === 'groups') {
    return (
      <GroupForm
        record={selectedRecord}
        records={data}
        onNavigate={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        onBack={handleBackToList}
        onSaved={async (saved) => {
          afterChange();
          const fresh = saved?.id ? await service.getById(saved.id).catch(() => saved) : saved;
          setSelectedRecord(fresh);
        }}
      />
    );
  }

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={config}
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        loading={formLoading}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={handleBackToList}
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
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      breadcrumbs={[{ label: 'Settings' }, { label: config.title }]}
    />
  );
}
