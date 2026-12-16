import { useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { UniversalDataView, DynamicFormView } from '../../common';
import { countryService } from '../../../services/resources/countryService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * Country Master Component
 * 
 * Configured with dynamic model metadata:
 * - Foreign Key (many2one): currency_id
 */
export const countryConfig = {
  title: 'Countries',
  subtitle: 'Configure nations, international dialing telephone codes, ISO codes, and national currencies',
  formDescription: 'Manage sovereign country definitions, ISO codes, phone prefixes, and national currency associations.',
  primaryKey: 'id',
  createButtonText: 'New Country',
  model: 'country',
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'Country Name', flex: 1, sortable: true },
    { field: 'code', headerName: 'ISO Code', width: 130, sortable: true },
    { field: 'phone_code', headerName: 'Phone Code', width: 140 },
    { field: 'currency_id__display', headerName: 'Currency', width: 130, sortable: false },
  ],
  formFields: MODEL_METADATA.country.fields,
};

// One page at a time from the server (POST /records/country/search).
const SERVER = { model: 'country', service: countryService };

export default function Country() {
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

    const pKey = countryConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const payload = {
      name: formData.name?.trim(),
      code: formData.code?.trim().toUpperCase(),
      phone_code: formData.phone_code?.trim(),
      currency_id: Number(formData.currency_id),
    };

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await countryService.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await countryService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save country record.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this country?')) return;
    try {
      await countryService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete country.');
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'Master' },
    { label: 'Country', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `Country #${selectedRecord[countryConfig.primaryKey]}`) : 'New Country',
    });
  }

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={countryConfig}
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
    <UniversalDataView
      config={countryConfig}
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
