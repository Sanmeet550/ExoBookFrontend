import { useState, useMemo } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { leadStatusService } from '../../../services/resources/leadStatusService';
import { opportunityStatusService } from '../../../services/resources/opportunityStatusService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * Reusable Status Master Component
 * Supports both Lead Status and Opportunity Status via statusType prop ('lead' | 'opportunity')
 */
export const createStatusConfig = (statusType = 'lead') => {
  const isOpp = statusType === 'opportunity';
  const modelKey = isOpp ? 'opportunityStatus' : 'leadStatus';
  return {
    title: isOpp ? 'Opportunity Status' : 'Lead Status',
    showSettingsIcon: true,
    primaryKey: 'id',
    createButtonText: 'New',
    model: modelKey,
    modelName: modelKey,
    draggableRows: true,
    defaultOrderBy: 'sequence',
    columns: [
      { field: 'name', headerName: 'Name', flex: 1.5, sortable: true, visible: true },
      { field: 'sequence', headerName: 'Sequence', width: 110, sortable: true, visible: false },
      {
        field: 'fold',
        headerName: 'Folded in Kanban',
        width: 150,
        sortable: true,
        visible: false,
        renderCell: (params) => (params.value ? 'Yes' : 'No'),
      },
      {
        field: 'is_won',
        headerName: 'Won Stage',
        width: 130,
        sortable: true,
        visible: false,
        renderCell: (params) => (params.value ? 'Yes' : 'No'),
      },
      { field: 'probability', headerName: 'Probability (%)', width: 130, sortable: true, visible: true },
    ],
    formFields: MODEL_METADATA[modelKey]?.fields || MODEL_METADATA.leadStatus.fields,
  };
};

// One page at a time from the server, in sequence order (the list's default sort).
const SERVERS = {
  lead: { model: 'lead_status', service: leadStatusService },
  opportunity: { model: 'opportunity_status', service: opportunityStatusService },
};

export default function LeadStatus({ parentBreadcrumb = 'Master', statusType = 'lead' }) {
  const isOpp = statusType === 'opportunity';
  const service = isOpp ? opportunityStatusService : leadStatusService;
  const config = useMemo(() => createStatusConfig(statusType), [statusType]);
  const statusLabel = isOpp ? 'Opportunity Status' : 'Lead Status';

  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVERS[isOpp ? 'opportunity' : 'lead']);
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

    const pKey = config.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const payload = {
      name: formData.name?.trim(),
      sequence: formData.sequence !== '' && formData.sequence !== null && formData.sequence !== undefined ? Number(formData.sequence) : 10,
      fold: Boolean(formData.fold),
      is_won: Boolean(formData.is_won),
      probability: formData.probability !== '' && formData.probability !== null && formData.probability !== undefined
        ? Math.min(100, Math.max(0, Number(formData.probability))) : 10,
      team_ids: Array.isArray(formData.team_ids) ? formData.team_ids.map(Number) : [],
    };

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await service.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await service.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      console.error(`${statusLabel} save error:`, err);
      setFormError(err.message || `Failed to save ${statusLabel.toLowerCase()} record.`);
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this stage?')) return;
    try {
      await service.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      console.error('Failed to delete stage:', err);
      setListError(err.message || 'Failed to delete stage.');
    }
  };

  /**
   * Reorders rows on drag-and-drop within the page shown (the list is sorted by sequence on the server).
   * The moved rows take the sequence numbers the page already uses, so rows of other pages keep their place.
   */
  const handleReorderRows = async (fromIndex, toIndex, currentList) => {
    if (fromIndex === toIndex || !Array.isArray(currentList)) return;

    const reordered = [...currentList];
    const [movedItem] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, movedItem);

    // Sequences of the page, in order; when some are equal, number from the smallest one up.
    const sequences = currentList.map((item) => Number(item.sequence ?? 10)).sort((a, b) => a - b);
    const distinct = new Set(sequences).size === sequences.length;
    const updatedList = reordered.map((item, idx) => ({
      ...item,
      sequence: distinct ? sequences[idx] : sequences[0] + idx,
    }));
    setData(updatedList);

    try {
      // Update only the records whose sequence actually changed
      const changedRecords = updatedList.filter((item) => {
        const orig = currentList.find((c) => c[config.primaryKey] === item[config.primaryKey]);
        return !orig || Number(orig.sequence) !== item.sequence;
      });
      await Promise.all(
        changedRecords.map((rec) =>
          service.update(rec[config.primaryKey], { sequence: rec.sequence })
        )
      );
    } catch (err) {
      console.error(`Failed to update ${statusLabel} sequence:`, err);
      setListError(err.message || `Failed to update ${statusLabel.toLowerCase()} sequence order.`);
    } finally {
      refresh(); // the server's order (or the old one, if saving failed)
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: parentBreadcrumb },
    ...(parentBreadcrumb === 'CRM' ? [{ label: 'Settings' }] : []),
    { label: statusLabel, onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `Stage #${selectedRecord[config.primaryKey]}`) : 'New Stage',
    });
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
      loading={formLoading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      onReorderRows={handleReorderRows}
      breadcrumbs={breadcrumbs}
    />
  );
}

