import { useCallback, useEffect, useMemo, useState } from 'react';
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
 */
export default function SecurityMaster({ screen }) {
  const config = SECURITY_SCREENS[screen];
  const service = securityServices[screen];
  const [data, setData] = useState([]);
  const [lookups, setLookups] = useState({ models: [], groups: [], privileges: [] });
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();
  const { refreshAccess } = useAuth();

  const loadData = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const [records, models, groups, privileges] = await Promise.all([
        service.getAll(),
        ...[LOOKUP_ENDPOINTS.models, LOOKUP_ENDPOINTS.groups, LOOKUP_ENDPOINTS.privileges]
          .map((endpoint) => relationCacheService.getRelationRecords(endpoint)),
      ]);
      setData(Array.isArray(records) ? records : []);
      setLookups({ models, groups, privileges });
    } catch (err) {
      setListError(err.message || `Failed to load ${config.title.toLowerCase()}.`);
    } finally {
      setLoading(false);
    }
  }, [service, config.title]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Names for the list columns (model label, group names, ...)
  const rows = useMemo(() => data.map((row) => config.decorate?.(row, lookups) || row), [data, lookups, config]);

  const handleOpenForm = (record = null) => {
    setSelectedRecord(record);
    setFormError(null);
    setFieldErrors({});
    setViewMode('form');
  };
  const handleBackToList = () => {
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
  };

  // Group / privilege names are cached for dropdowns; the signed-in user's own rights may change too.
  const afterChange = () => {
    Object.values(LOOKUP_ENDPOINTS).forEach((endpoint) => relationCacheService.clear(endpoint));
    refreshAccess();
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
      await loadData();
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
      setData((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setListError(err.message || 'Failed to delete.');
    }
  };

  useRecordRoute({ viewMode, selectedRecord, data, loading, onOpen: handleOpenForm, onClose: handleBackToList });

  if (viewMode === 'form' && screen === 'groups') {
    return (
      <GroupForm
        record={selectedRecord}
        records={data}
        lookups={lookups}
        onNavigate={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        onBack={handleBackToList}
        onSaved={async (saved) => {
          afterChange();
          await loadData();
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
      data={rows}
      loading={loading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(data.find((item) => item.id === rec.id) || rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      breadcrumbs={[{ label: 'Settings' }, { label: config.title }]}
    />
  );
}
