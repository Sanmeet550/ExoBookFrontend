import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography,
} from '@mui/material';
import { CableOutlined, SendOutlined, ArchiveOutlined, UnarchiveOutlined } from '@mui/icons-material';
import useRecordRoute from '../../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { useCompany } from '../../../context/CompanyContext';
import { useAuth } from '../../../context/AuthContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { outgoingMailServerService } from '../../../services/resources/outgoingMailServerService';
import { ENCRYPTIONS, actionButtonSx, labelOf, toNumber, withSavedPasswordHint } from './mailServerShared';

/**
 * Settings > Technical > Email > Outgoing Mail Servers (Odoo-style).
 *
 * SMTP servers ExoBook sends through (backend: api/mail_server.py, services/mail/outgoing.py).
 * Which server sends an email: the sender restriction (exact address, then domain), then the company's
 * own server, the default server and the lowest priority number. Buttons on a saved server:
 * Test Connection (sends nothing), Send Test Email (logged in the Email Logs like every email) and
 * Archive / Activate.
 */
const STATUS_LABELS = { never: 'Never tested', success: 'Success', failed: 'Failed' };

export const outgoingMailServersConfig = {
  title: 'Outgoing Mail Servers',
  chatterModel: 'outgoing_mail_server',
  subtitle: 'SMTP servers ExoBook sends email through',
  primaryKey: 'id',
  createButtonText: 'New Outgoing Server',
  columns: [
    { field: 'name', headerName: 'Name', flex: 1, sortable: true },
    { field: 'host', headerName: 'SMTP Server', flex: 1, sortable: true },
    { field: 'port', headerName: 'SMTP Port', width: 90 },
    { field: 'username', headerName: 'Username', flex: 1 },
    { field: 'encryption_label', headerName: 'Encryption', width: 110 },
    { field: 'company_name', headerName: 'Company', width: 130, sortable: true },
    { field: 'priority', headerName: 'Priority', width: 80, sortable: true },
    { field: 'active', headerName: 'Active', width: 80, type: 'boolean' },
    {
      field: 'last_connection_status_label', headerName: 'Last Connection Status', width: 150, type: 'chip',
      chipColors: { Success: 'success', Failed: 'error', 'Never tested': 'default' },
    },
  ],
  formFields: [
    { name: 'section_general', label: 'General Information', type: 'section', cols: 1 },
    { name: 'name', label: 'Name', type: 'text', required: true, cols: 3 },
    { name: 'host', label: 'SMTP Server Hostname (e.g. smtp.gmail.com)', type: 'text', required: true, cols: 3 },
    { name: 'port', label: 'SMTP Port', type: 'number', cols: 3, helperText: 'Empty: 465 (SSL/TLS), 587 (STARTTLS), 25 (none)' },
    { name: 'username', label: 'Username', type: 'text', cols: 3, helperText: 'Empty: the server accepts mail without login' },
    { name: 'password', label: 'Password', type: 'password', cols: 3 },
    {
      name: 'company_id', label: 'Company', type: 'many2one', cols: 3,
      relation: { endpoint: '/company/view/all', value_field: 'id', label_field: 'name' },
    },
    { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },

    { name: 'section_security', label: 'Connection Security', type: 'section', cols: 1 },
    { name: 'encryption', label: 'Encryption Type', type: 'selection', options: ENCRYPTIONS, default: 'starttls', required: true, cols: 3 },
    { name: 'verify_ssl', label: 'SSL Certificate Verification', type: 'boolean', default: true, cols: 3 },
    { name: 'timeout', label: 'Connection Timeout (seconds)', type: 'number', default: 30, cols: 3 },

    { name: 'section_server', label: 'Server Configuration', type: 'section', cols: 1 },
    { name: 'priority', label: 'Priority (lower is used first)', type: 'number', default: 10, cols: 3 },
    { name: 'is_default', label: 'Default Outgoing Server', type: 'boolean', cols: 3 },
    { name: 'max_message_size', label: 'Maximum Message Size (MB)', type: 'number', cols: 3, helperText: 'Empty: the server’s own limit' },
    {
      name: 'from_filter', label: 'Sender Address Restrictions', type: 'text', cols: 2,
      helperText: 'Addresses and/or domains this server may send for, e.g. sales@acme.com, acme.in. Empty: any sender.',
    },
    { name: 'rate_limit', label: 'Rate Limit (emails per minute)', type: 'number', cols: 2, helperText: 'Applied by the mail worker' },
    { name: 'last_connection_date', label: 'Last Connection', type: 'datetime', readOnly: true, cols: 3 },
    {
      name: 'last_connection_status', label: 'Last Connection Status', type: 'selection', readOnly: true, cols: 3,
      options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
    },
    { name: 'last_error', label: 'Last Error', type: 'textarea', readOnly: true, rows: 2, cols: 1 },
  ],
};
const savedPasswordConfig = withSavedPasswordHint(outgoingMailServersConfig);

const decorate = (server) => ({
  ...server,
  company_name: server.company_name ?? server.company_id__display ?? null,
  encryption_label: labelOf(ENCRYPTIONS, server.encryption),
  last_connection_status_label: STATUS_LABELS[server.last_connection_status] || server.last_connection_status,
});
// Display columns sorted on the server by a model field.
const SORT_FIELDS = { last_connection_status_label: 'last_connection_status', encryption_label: 'encryption', company_name: 'company_id' };

/** Send Test Email: recipient, optional sender (default: the server's username when it is an address). */
function TestEmailDialog({ server, open, onClose, onSent }) {
  const { user } = useAuth();
  const [emailTo, setEmailTo] = useState('');
  const [emailFrom, setEmailFrom] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (open) {
      setEmailTo(user?.login?.includes('@') ? user.login : '');
      setEmailFrom('');
      setResult(null);
    }
  }, [open, user]);

  const send = async () => {
    setSending(true);
    setResult(null);
    try {
      const payload = { email_to: emailTo.trim() };
      if (emailFrom.trim()) payload.email_from = emailFrom.trim();
      const response = await outgoingMailServerService.sendTestEmail(server.id, payload);
      setResult({ ok: response.ok, message: response.message });
      onSent?.();
    } catch (err) {
      setResult({ ok: false, message: err.fieldErrors?.email_to || err.fieldErrors?.email_from || err.message });
    } finally {
      setSending(false);
    }
  };

  const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { sx: { fontSize: 'var(--font-sm)' } } };
  return (
    <Dialog open={open} onClose={sending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-md)', fontWeight: 700 }}>Send Test Email · {server?.name}</DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <TextField size="small" label="To" required value={emailTo} onChange={(e) => setEmailTo(e.target.value)} {...fieldSx} />
        <TextField size="small" label="From" value={emailFrom} onChange={(e) => setEmailFrom(e.target.value)}
          placeholder={server?.username?.includes('@') ? server.username : 'sender@yourdomain.com'}
          helperText={server?.from_filter ? `Allowed senders: ${server.from_filter}` : 'Empty: the server’s username'}
          {...fieldSx} />
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary' }}>
          The email is sent now through this server and recorded in the Email Logs.
        </Typography>
        {result && (
          <Alert severity={result.ok ? 'success' : 'error'} sx={{ fontSize: 'var(--font-base)' }}>{result.message}</Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={sending} sx={{ textTransform: 'none' }}>Close</Button>
        <Button variant="contained" onClick={send} disabled={sending || !emailTo.trim()}
          startIcon={sending ? <CircularProgress size={12} color="inherit" /> : <SendOutlined sx={{ fontSize: 18 }} />}
          sx={{ textTransform: 'none', bgcolor: 'var(--color-primary)' }}>
          Send
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function OutgoingMailServers() {
  const [data, setData] = useState([]); // the records on screen (record navigation in the form)
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [busyAction, setBusyAction] = useState(null);
  const [testEmailOpen, setTestEmailOpen] = useState(false);
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const pKey = outgoingMailServersConfig.primaryKey;

  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  // One page at a time from the server (POST /records/<table>/search: never the password, only the active
  // company's servers): reloaded when the active company changes.
  const server = useMemo(() => ({
    model: outgoingMailServersConfig.chatterModel, mapRecord: decorate, sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`,
  }), [reloadKey, activeCompanyId]);

  // The form shows the server as the API returns it (has_password...); a record opened by its URL may not be
  // on the page loaded.
  const openRequest = useRef(0);
  const handleOpenForm = async (record = null) => {
    const request = ++openRequest.current;
    setFormError(null);
    setFieldErrors({});
    if (!record?.[pKey]) {
      setSelectedRecord(record);
      setViewMode('form');
      return;
    }
    try {
      const fresh = decorate(await outgoingMailServerService.getById(record[pKey]));
      if (request !== openRequest.current) return;
      setSelectedRecord(fresh);
      setViewMode('form');
    } catch (err) {
      if (request !== openRequest.current) return;
      notify.error(err.message || 'Failed to load the server.');
      handleBackToList();
    }
  };

  function handleBackToList() {
    openRequest.current += 1;
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
  }

  const refreshSelected = async (id) => {
    const fresh = decorate(await outgoingMailServerService.getById(id));
    setSelectedRecord(fresh);
    refresh();
    return fresh;
  };

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);
    const payload = {
      name: formData.name?.trim(),
      host: formData.host?.trim(),
      port: toNumber(formData.port),
      username: formData.username?.trim() || null,
      company_id: formData.company_id ? Number(formData.company_id) : null,
      active: Boolean(formData.active),
      encryption: formData.encryption,
      verify_ssl: Boolean(formData.verify_ssl),
      timeout: toNumber(formData.timeout) ?? 30,
      priority: toNumber(formData.priority) ?? 10,
      is_default: Boolean(formData.is_default),
      from_filter: formData.from_filter?.trim() || null,
      max_message_size: toNumber(formData.max_message_size),
      rate_limit: toNumber(formData.rate_limit),
    };
    if (formData.password) payload.password = formData.password; // blank = keep the saved password

    try {
      const saved = isExisting
        ? await outgoingMailServerService.update(selectedRecord[pKey], payload)
        : await outgoingMailServerService.create(payload);
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      const nextRecord = savedRecordOf(saved, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(decorate({ ...nextRecord, password: undefined }));
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save the outgoing mail server.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this outgoing mail server? Emails already sent stay in the Email Logs.')) return;
    try {
      await outgoingMailServerService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete the outgoing mail server.');
    }
  };

  const runAction = async (name, action) => {
    setBusyAction(name);
    try {
      await action();
    } catch (err) {
      notify.error(err.message || 'The action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTest = () => runAction('test', async () => {
    try {
      const result = await outgoingMailServerService.testConnection(selectedRecord[pKey]);
      if (result.ok) notify.success(result.message);
      else notify.error(result.message);
    } finally {
      await refreshSelected(selectedRecord[pKey]); // Last Connection Status changed either way
    }
  });

  const handleArchiveToggle = () => runAction('archive', async () => {
    const active = !selectedRecord.active;
    await outgoingMailServerService.update(selectedRecord[pKey], { active });
    await refreshSelected(selectedRecord[pKey]);
    notify.success(active ? 'Server activated.' : MESSAGES.archived);
  });

  useRecordRoute({
    viewMode, selectedRecord, data, onOpen: handleOpenForm, onClose: handleBackToList,
    lookup: (id) => data.find((item) => String(item[pKey]) === String(id)) || (/^\d+$/.test(id) ? { [pKey]: Number(id) } : null),
  });

  const breadcrumbs = [
    { label: 'Settings' },
    { label: 'Outgoing Mail Servers', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({ label: selectedRecord ? selectedRecord.name : 'New Outgoing Server' });
  }

  if (viewMode === 'form') {
    const isExisting = Boolean(selectedRecord?.[pKey]);
    const busy = Boolean(busyAction);
    const spinner = (name) => (busyAction === name ? <CircularProgress size={12} /> : null);
    return (
      <>
        <DynamicFormView
          statusBarSlot={isExisting ? (
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
              <Button size="small" variant="outlined" disabled={busy} onClick={handleTest} sx={actionButtonSx}
                startIcon={spinner('test') || <CableOutlined sx={{ fontSize: 18 }} />}>
                Test Connection
              </Button>
              <Button size="small" variant="outlined" disabled={busy || !selectedRecord.active}
                onClick={() => setTestEmailOpen(true)} sx={actionButtonSx}
                startIcon={<SendOutlined sx={{ fontSize: 18 }} />}>
                Send Test Email
              </Button>
              <Button size="small" variant="outlined" disabled={busy} onClick={handleArchiveToggle} sx={actionButtonSx}
                startIcon={spinner('archive') || (selectedRecord.active
                  ? <ArchiveOutlined sx={{ fontSize: 18 }} /> : <UnarchiveOutlined sx={{ fontSize: 18 }} />)}>
                {selectedRecord.active ? 'Archive' : 'Activate'}
              </Button>
            </Box>
          ) : null}
          config={selectedRecord?.has_password ? savedPasswordConfig : outgoingMailServersConfig}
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
        {isExisting && (
          <TestEmailDialog server={selectedRecord} open={testEmailOpen} onClose={() => setTestEmailOpen(false)}
            onSent={() => refreshSelected(selectedRecord[pKey])} />
        )}
      </>
    );
  }

  return (
    <DynamicListView
      config={outgoingMailServersConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onEditClick={(rec) => handleOpenForm(rec)}
      onDeleteClick={handleDelete}
      onRefresh={refresh}
      breadcrumbs={breadcrumbs}
    />
  );
}
