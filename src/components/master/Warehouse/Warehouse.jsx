import { useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { warehouseService } from '../../../services/resources/warehouseService';
import { MODEL_METADATA } from '../../../config/modelMetadata';
import { useAuth } from '../../../context/AuthContext';

/**
 * Warehouse Master Component
 * 
 * Configured with dynamic model metadata:
 * - Foreign Keys (many2one): company_id
 * - Endpoints: GET /warehouse/view/all, POST /warehouse/create, PATCH /warehouse/update/{id}, DELETE /warehouse/delete/{id}
 */
export const warehouseConfig = {
  title: 'Warehouses',
  primaryKey: 'id',
  createButtonText: 'New Warehouse',
  model: 'warehouse',
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'Warehouse Name', flex: 1, sortable: true },
    { field: 'code', headerName: 'Code', width: 120, sortable: true },
    { field: 'company_id__display', headerName: 'Company', width: 160, sortable: false },
  ],
  formFields: MODEL_METADATA.warehouse.fields,
};

// One page at a time from the server (POST /records/warehouse/search).
const SERVER = { model: 'warehouse', service: warehouseService };

export default function Warehouse() {
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();
  // Fields of an application that is not installed (field.application) are not shown.
  const { isInstalled } = useAuth();
  const manufacturing = isInstalled('manufacturing');
  const formConfig = manufacturing ? warehouseConfig : {
    ...warehouseConfig, formFields: warehouseConfig.formFields.filter((field) => field.application !== 'manufacturing'),
  };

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

    const pKey = warehouseConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const payload = {
      name: formData.name?.trim(),
      code: formData.code?.trim().toUpperCase(),
      company_id: formData.company_id ? Number(formData.company_id) : undefined,
      reception_steps: formData.reception_steps || undefined,
      delivery_steps: formData.delivery_steps || undefined,
      manufacture_steps: manufacturing ? (formData.manufacture_steps || undefined) : undefined,
    };

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await warehouseService.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await warehouseService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save warehouse record.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this warehouse?')) return;
    try {
      await warehouseService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete warehouse.');
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'Master' },
    { label: 'Warehouse', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `Warehouse #${selectedRecord[warehouseConfig.primaryKey]}`) : 'New Warehouse',
    });
  }

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={formConfig}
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
      config={warehouseConfig}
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

