import { useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { crmTagService } from '../../../services/resources/crmTagService';
import { relationCacheService } from '../../../services/relationCacheService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * CRM > Settings > Tags: the labels picked in the Tags field of leads and opportunities.
 * Endpoints: GET /crm_tag/view/all, POST /crm_tag/create, PATCH /crm_tag/update/{id}, DELETE /crm_tag/delete/{id}
 */
export const crmTagConfig = {
  title: 'Tags',
  primaryKey: 'id',
  createButtonText: 'New',
  model: 'crmTag',
  columns: [{ field: 'name', headerName: 'Tag Name', flex: 1, sortable: true }],
  formFields: MODEL_METADATA.crmTag.fields,
};

// One page at a time from the server (POST /records/crm_tag/search).
const SERVER = { model: 'crm_tag', service: crmTagService };

export default function CrmTag() {
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();

  // The list rows hold the listed columns only: the form loads the whole record.
  const handleOpenForm = async (record = null) => {
    setFormError(null);
    setFieldErrors({});
    let full = record;
    if (record?.id) {
      setFormLoading(true);
      full = await fetchRecord(record);
      setFormLoading(false);
      if (!full) return;
    }
    setSelectedRecord(full);
    setViewMode('form');
  };

  const handleBackToList = () => {
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
  };

  // The lead form reads tags through the relation cache: drop it so it sees the change.
  const refreshTagChoices = () => relationCacheService.clear('/crm_tag/view/all');

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});
    const isExisting = Boolean(selectedRecord?.id);
    const payload = { name: formData.name?.trim() };
    try {
      const savedRecord = isExisting
        ? await crmTagService.update(selectedRecord.id, payload)
        : await crmTagService.create(payload);
      refreshTagChoices();
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save tag.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this tag? It is removed from every lead and opportunity that uses it.')) return;
    try {
      await crmTagService.delete(id);
      refreshTagChoices();
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete tag.');
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'CRM' },
    { label: 'Settings' },
    { label: 'Tags', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={crmTagConfig}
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
      config={crmTagConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={formLoading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      breadcrumbs={breadcrumbs}
    />
  );
}
