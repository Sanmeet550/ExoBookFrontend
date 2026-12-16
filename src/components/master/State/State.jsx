import { useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { stateService } from '../../../services/resources/stateService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * State Master Component
 * 
 * Configured with dynamic model metadata:
 * - Foreign Key (many2one): country_id
 */
export const stateConfig = {
  title: 'States & Provinces',
  subtitle: 'Configure regional divisions, states, provinces, and territorial subdivisions mapped to countries',
  formDescription: 'Manage regional state and province records linked with their respective sovereign nations.',
  primaryKey: 'id',
  createButtonText: 'New State',
  model: 'state',
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'State / Province Name', flex: 1, sortable: true },
    { field: 'code', headerName: 'State Code', width: 140, sortable: true },
    { field: 'country_id__display', headerName: 'Country', width: 160, sortable: false },
  ],
  formFields: MODEL_METADATA.state.fields,
};

// One page at a time from the server (POST /records/state/search).
const SERVER = { model: 'state', service: stateService };

export default function State() {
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

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});

    const pKey = stateConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const payload = {
      name: formData.name?.trim(),
      code: formData.code?.trim().toUpperCase(),
      country_id: Number(formData.country_id),
    };

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await stateService.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await stateService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save state record.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this state/province?')) return;
    try {
      await stateService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete state.');
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'Master' },
    { label: 'State', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `State #${selectedRecord[stateConfig.primaryKey]}`) : 'New State',
    });
  }

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={stateConfig}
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
      config={stateConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={formLoading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onEditClick={(rec) => handleOpenForm(rec)}
      onDeleteClick={handleDelete}
      breadcrumbs={breadcrumbs}
    />
  );
}
