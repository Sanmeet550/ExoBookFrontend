import { useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { activityTypeService } from '../../../services/resources/activityService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * CRM > Settings > Activity Types: what can be scheduled on a lead (Call, Meeting, Email, To-Do ...).
 * "Due After (days)" sets the default due date; the kind sets the icon (and Meeting feeds the form's
 * Meeting button). A type in use cannot be deleted: untick Active to retire it.
 * Endpoints: GET /activity_type/view/all, POST /activity_type/create, PATCH /activity_type/update/{id},
 * DELETE /activity_type/delete/{id}
 */
const KINDS = { call: 'Phone Call', meeting: 'Meeting', email: 'Email', todo: 'To-Do' };

export const activityTypeConfig = {
  title: 'Activity Types',
  primaryKey: 'id',
  createButtonText: 'New',
  model: 'activityType',
  columns: [
    { field: 'sequence', headerName: 'Sequence', width: 100, sortable: true },
    { field: 'name', headerName: 'Name', flex: 1, sortable: true },
    { field: 'category_label', headerName: 'Kind', width: 140, sortable: false },
    { field: 'default_days', headerName: 'Due After (days)', width: 150, sortable: true },
    { field: 'active_label', headerName: 'Active', width: 90, sortable: false },
  ],
  chatterModel: 'mail_activity_type',
  formFields: MODEL_METADATA.activityType.fields,
};

const mapRecord = (row) => ({ ...row, category_label: KINDS[row.category] || row.category, active_label: row.active ? 'Yes' : 'No' });
const SERVER = { model: 'mail_activity_type', service: activityTypeService, mapRecord };

export default function ActivityType() {
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();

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
    const isExisting = Boolean(selectedRecord?.id);
    const text = (value) => (value && String(value).trim() ? String(value).trim() : null);
    const payload = {
      name: formData.name?.trim(),
      category: formData.category || 'todo',
      default_days: Number(formData.default_days) || 0,
      sequence: formData.sequence === '' || formData.sequence === undefined ? 10 : Number(formData.sequence),
      active: formData.active !== false,
      default_summary: text(formData.default_summary),
      default_note: text(formData.default_note),
    };
    try {
      const saved = isExisting
        ? await activityTypeService.update(selectedRecord.id, payload)
        : await activityTypeService.create(payload);
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      const nextRecord = savedRecordOf(saved, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save the activity type.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this activity type?')) return;
    try {
      await activityTypeService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'This type is in use: untick Active to retire it instead.');
    }
  };

  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'CRM' },
    { label: 'Settings' },
    { label: 'Activity Types', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={activityTypeConfig}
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
      config={activityTypeConfig}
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
