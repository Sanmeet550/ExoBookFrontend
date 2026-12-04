import { useState, useEffect, useCallback, useMemo } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { ArchiveOutlined, UnarchiveOutlined } from '@mui/icons-material';
import useRecordRoute from '../../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { useCompany } from '../../../context/CompanyContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { mailAliasService } from '../../../services/resources/mailAliasService';
import { actionButtonSx } from './mailServerShared';

/**
 * Settings > Technical > Email > Email Aliases (backend: api/mail_alias.py, services/mail/routing.py).
 *
 * An alias is an address ExoBook receives mail on and what to do with it, e.g.
 *   support@exobook.com -> Helpdesk Ticket   sales@exobook.com -> CRM Lead   info@exobook.com -> General Inbox
 * Routing rules: who may write (everyone / known contacts), follow-ups without reply headers join the
 * existing record, and the defaults for created records (team, assignee). Replies to any email of a
 * record always go back to that record, alias or not.
 */
const CONTACT_POLICIES = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'partners', label: 'Known contacts only' },
];
const FALLBACK_TARGETS = [{ value: 'inbox', label: 'General Inbox (no record)' }];

const buildConfig = (targets) => ({
  title: 'Email Aliases',
  chatterModel: 'mail_alias',
  subtitle: 'Addresses ExoBook receives email on, and where each email goes',
  primaryKey: 'id',
  createButtonText: 'New Alias',
  columns: [
    { field: 'name', headerName: 'Alias Name', flex: 1, sortable: true },
    { field: 'email', headerName: 'Email Address', flex: 1.3, sortable: true },
    { field: 'model_label', headerName: 'Destination', flex: 1, sortable: true },
    { field: 'company_name', headerName: 'Company', width: 130, sortable: true },
    { field: 'contact_policy_label', headerName: 'Accepts', width: 150 },
    { field: 'active', headerName: 'Active', width: 80, type: 'boolean' },
  ],
  formFields: [
    { name: 'section_alias', label: 'Alias', type: 'section', cols: 1 },
    { name: 'name', label: 'Alias Name (e.g. Support)', type: 'text', required: true, cols: 3 },
    { name: 'alias_name', label: 'Address (before @)', type: 'text', required: true, cols: 3, helperText: 'e.g. support' },
    { name: 'alias_domain', label: 'Domain (after @)', type: 'text', required: true, cols: 3, helperText: 'e.g. exobook.com' },
    { name: 'email', label: 'Email Address', type: 'text', readOnly: true, cols: 3 },
    { name: 'model_name', label: 'Destination', type: 'selection', options: targets, default: 'inbox', required: true, cols: 3 },
    {
      name: 'company_id', label: 'Company', type: 'many2one', cols: 3,
      relation: { endpoint: '/company/view/all', value_field: 'id', label_field: 'name' },
    },
    { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },
    { name: 'description', label: 'Description', type: 'textarea', rows: 2, cols: 1 },

    { name: 'section_rules', label: 'Routing Rules', type: 'section', cols: 1 },
    { name: 'contact_policy', label: 'Accept Emails From', type: 'selection', options: CONTACT_POLICIES, default: 'everyone', required: true, cols: 2 },
    {
      name: 'thread_by_subject', label: 'Join follow-ups to the existing record', type: 'boolean', default: true, cols: 2,
      helperText: 'Same sender and subject within 14 days, even without reply headers: no duplicate record',
    },

    { name: 'section_defaults', label: 'Defaults for Created Records', type: 'section', cols: 1 },
    {
      name: 'helpdesk_team_id', label: 'Helpdesk Team (tickets)', type: 'many2one', cols: 3,
      relation: { endpoint: '/helpdesk/team/view/all', value_field: 'id', label_field: 'name' },
    },
    {
      name: 'sales_team_id', label: 'Sales Team (leads)', type: 'many2one', cols: 3,
      relation: { endpoint: '/sales_team/view/all', value_field: 'id', label_field: 'name' },
    },
    {
      name: 'user_id', label: 'Assign To / Salesperson', type: 'many2one', cols: 3,
      relation: { endpoint: '/view/users', value_field: 'id', label_field: 'name' },
    },
  ],
});

const decorate = (alias) => ({
  ...alias,
  contact_policy_label: CONTACT_POLICIES.find((p) => p.value === alias.contact_policy)?.label || alias.contact_policy,
});

export default function EmailAliases() {
  const [data, setData] = useState([]);
  const [targets, setTargets] = useState(FALLBACK_TARGETS);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  // Built once per target list: DynamicFormView resets its fields whenever the config object changes.
  const config = useMemo(() => buildConfig(targets), [targets]);

  useEffect(() => {
    mailAliasService.targets()
      .then((list) => Array.isArray(list) && list.length && setTargets(list.map(({ value, label }) => ({ value, label }))))
      .catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const records = await mailAliasService.getAll();
      setData(Array.isArray(records) ? records.map(decorate) : []);
    } catch (err) {
      setListError(err.message || 'Failed to load email aliases.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenForm = (record = null) => {
    setSelectedRecord(record);
    setFormError(null);
    setFieldErrors({});
    setViewMode('form');
  };
  const handleBackToList = () => {
    setSelectedRecord(null);
    setViewMode('list');
  };

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});
    const isExisting = Boolean(selectedRecord?.id);
    const idOrNull = (value) => (value ? Number(value) : null);
    const payload = {
      name: formData.name?.trim(),
      alias_name: formData.alias_name?.trim(),
      alias_domain: formData.alias_domain?.trim(),
      model_name: formData.model_name,
      company_id: idOrNull(formData.company_id),
      active: Boolean(formData.active),
      description: formData.description?.trim() || null,
      contact_policy: formData.contact_policy,
      thread_by_subject: Boolean(formData.thread_by_subject),
      helpdesk_team_id: idOrNull(formData.helpdesk_team_id),
      sales_team_id: idOrNull(formData.sales_team_id),
      user_id: idOrNull(formData.user_id),
    };
    try {
      const saved = isExisting
        ? await mailAliasService.update(selectedRecord.id, payload)
        : await mailAliasService.create(payload);
      await loadData();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      const next = savedRecordOf(saved, payload, selectedRecord);
      if (next) setSelectedRecord(decorate(next));
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save the alias.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this alias? Emails sent to it will be refused. Emails already received are kept.')) return;
    try {
      await mailAliasService.delete(id);
      notify.success(MESSAGES.deleted);
      setData((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setListError(err.message || 'Failed to delete the alias.');
    }
  };

  const handleArchiveToggle = async () => {
    try {
      const saved = await mailAliasService.update(selectedRecord.id, { active: !selectedRecord.active });
      setSelectedRecord(decorate(saved));
      await loadData();
      notify.success(saved.active ? 'Alias activated.' : MESSAGES.archived);
    } catch (err) {
      notify.error(err.message);
    }
  };

  useRecordRoute({ viewMode, selectedRecord, data, loading, onOpen: handleOpenForm, onClose: handleBackToList });

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        statusBarSlot={selectedRecord?.id ? (
          <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
            <Typography sx={{ fontSize: '0.6875rem', color: '#64748B' }}>{selectedRecord.email}</Typography>
            <Button size="small" variant="outlined" sx={actionButtonSx} onClick={handleArchiveToggle}
              startIcon={selectedRecord.active ? <ArchiveOutlined sx={{ fontSize: 15 }} /> : <UnarchiveOutlined sx={{ fontSize: 15 }} />}>
              {selectedRecord.active ? 'Archive' : 'Activate'}
            </Button>
          </Box>
        ) : null}
        config={config}
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={handleOpenForm}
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
      loading={loading}
      error={listError}
      onRowClick={handleOpenForm}
      onCreateClick={() => handleOpenForm(null)}
      onEditClick={handleOpenForm}
      onDeleteClick={handleDelete}
      breadcrumbs={[{ label: 'Settings' }, { label: 'Email Aliases' }]}
    />
  );
}
