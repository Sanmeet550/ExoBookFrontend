import { useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { jobPositionService } from '../../../services/resources/jobPositionService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * JobPosition Master Component
 * 
 * Configured with dynamic model metadata:
 * - Foreign Keys (many2one): company_id, department_id (cascading dependency on company_id)
 * - Endpoints: GET /job_position/view/all, POST /job_position/create, PATCH /job_position/update/{id}, DELETE /job_position/delete/{id}
 */
export const jobPositionConfig = {
  title: 'Job Positions',
  primaryKey: 'id',
  createButtonText: 'New Job Position',
  model: 'jobPosition',
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'Job Title / Position', flex: 1, sortable: true },
    { field: 'department_id__display', headerName: 'Department', width: 160, sortable: false },
    { field: 'company_id__display', headerName: 'Company', width: 160, sortable: false },
  ],
  formFields: MODEL_METADATA.jobPosition.fields,
};

// One page at a time from the server (POST /records/job_position/search).
const SERVER = { model: 'job_position', service: jobPositionService };

export default function JobPosition() {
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

    const pKey = jobPositionConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const payload = {
      name: formData.name?.trim(),
      company_id: Number(formData.company_id),
      department_id: Number(formData.department_id),
    };

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await jobPositionService.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await jobPositionService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save job position.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this job position?')) return;
    try {
      await jobPositionService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete job position.');
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'Master' },
    { label: 'Job Position', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `Position #${selectedRecord[jobPositionConfig.primaryKey]}`) : 'New Job Position',
    });
  }

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={jobPositionConfig}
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
      config={jobPositionConfig}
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

