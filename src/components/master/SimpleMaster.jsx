import { useMemo, useState } from 'react';
import useRecordRoute from '../../navigation/useRecordRoute';
import useServerRecords from './useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../common';

/**
 * SimpleMaster: a settings screen (list page by page from the server + form) for small tables such as
 * CRM > Settings > Lost Reasons, Sources, Mediums, Campaigns, Targets.
 *
 *   <SimpleMaster
 *     config={{ title, model, columns, formFields, chatterModel }}   DynamicListView / DynamicFormView config
 *     table="crm_lost_reason"           backend table (POST /records/{table}/search)
 *     service={lostReasonService}       createResourceService(...) of the table
 *     breadcrumbs={['CRM', 'Settings']} labels before the title
 *     toPayload={(formData) => ({...})} what is sent on save
 *     mapRecord={(row) => row}          optional: a server row shaped for the columns
 *     deleteMessage="..."               optional confirmation text
 *   />
 */
export default function SimpleMaster({ config, table, service, breadcrumbs = [], toPayload, mapRecord, deleteMessage }) {
  const serverOptions = useMemo(() => ({ model: table, service, mapRecord }), [table, service, mapRecord]);
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(serverOptions);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();
  const fullConfig = { primaryKey: 'id', createButtonText: 'New', ...config };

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
    const payload = toPayload(formData);
    try {
      const saved = isExisting ? await service.update(selectedRecord.id, payload) : await service.create(payload);
      refresh();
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
    if (!window.confirm(deleteMessage || 'Delete this record?')) return;
    try {
      await service.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'It is in use: untick Active to retire it instead.');
    }
  };

  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const crumbs = [
    ...breadcrumbs.map((label) => ({ label })),
    { label: config.title, onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={fullConfig}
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
      config={fullConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={formLoading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      breadcrumbs={crumbs}
    />
  );
}
