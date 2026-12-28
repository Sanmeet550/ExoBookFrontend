import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from '@mui/material';
import {
  CableOutlined, CloudDownloadOutlined, HistoryOutlined, ArchiveOutlined, UnarchiveOutlined,
} from '@mui/icons-material';
import useRecordRoute from '../../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { useCompany } from '../../../context/CompanyContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { incomingMailServerService } from '../../../services/resources/incomingMailServerService';
import { formatDateTime } from '../../../utils/dateTime';
import { ENCRYPTIONS, actionButtonSx, labelOf, toNumber, withSavedPasswordHint } from './mailServerShared';

/**
 * Settings > Technical > Email > Incoming Mail Servers (Odoo-style).
 *
 * A mailbox ExoBook reads with IMAP or POP3 (backend: api/mail_server.py, services/mail/fetch.py).
 * Buttons on a saved server: Test Connection (logs in, changes nothing), Fetch Now (imports new emails),
 * Fetch History, and Archive / Activate. The password is write-only: the API never sends it back, so
 * the field stays empty and "blank" means "keep the saved password".
 */
const SERVER_TYPES = [{ value: 'imap', label: 'IMAP' }, { value: 'pop3', label: 'POP3' }];
const STATUS_LABELS = { never: 'Never fetched', running: 'Running', success: 'Success', failed: 'Failed' };
const RUN_LABELS = { running: 'Running', success: 'Success', partial: 'Partly failed', failed: 'Failed' };

export const incomingMailServersConfig = {
  title: 'Incoming Mail Servers',
  chatterModel: 'incoming_mail_server',
  subtitle: 'Mailboxes ExoBook reads with IMAP or POP3',
  primaryKey: 'id',
  createButtonText: 'New Incoming Server',
  columns: [
    { field: 'name', headerName: 'Name', flex: 1, sortable: true },
    { field: 'server_type_label', headerName: 'Server Type', width: 100, sortable: true },
    { field: 'host', headerName: 'Server Hostname', flex: 1, sortable: true },
    { field: 'port', headerName: 'Port', width: 70 },
    { field: 'username', headerName: 'Username', flex: 1 },
    { field: 'encryption_label', headerName: 'Encryption', width: 110 },
    { field: 'company_name', headerName: 'Company', width: 130, sortable: true },
    { field: 'active', headerName: 'Active', width: 80, type: 'boolean' },
    { field: 'last_fetch_date', headerName: 'Last Fetch Date', width: 150, sortable: true },
    {
      field: 'last_fetch_status_label', headerName: 'Last Fetch Status', width: 130, type: 'chip',
      chipColors: { Success: 'success', Failed: 'error', Running: 'info', 'Never fetched': 'default' },
    },
  ],
  formFields: [
    { name: 'section_general', label: 'General Information', type: 'section', cols: 1 },
    { name: 'name', label: 'Name', type: 'text', required: true, cols: 3 },
    { name: 'server_type', label: 'Server Type', type: 'selection', options: SERVER_TYPES, default: 'imap', required: true, cols: 3 },
    {
      name: 'company_id', label: 'Company', type: 'many2one', cols: 3,
      relation: { endpoint: '/company/view/all', value_field: 'id', label_field: 'name' },
    },
    { name: 'host', label: 'Server Hostname (e.g. imap.gmail.com)', type: 'text', required: true, cols: 3 },
    { name: 'port', label: 'Port', type: 'number', cols: 3, helperText: 'Empty: standard port (IMAP 993 / 143, POP3 995 / 110)' },
    { name: 'username', label: 'Username', type: 'text', required: true, cols: 3 },
    { name: 'password', label: 'Password', type: 'password', cols: 3 },
    { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },
    { name: 'is_default', label: 'Default Incoming Server', type: 'boolean', cols: 3 },

    { name: 'section_connection', label: 'Connection Configuration', type: 'section', cols: 1 },
    { name: 'encryption', label: 'Encryption Type', type: 'selection', options: ENCRYPTIONS, default: 'ssl', required: true, cols: 3 },
    {
      name: 'verify_ssl', label: 'Verify SSL Certificate', type: 'boolean', default: true, cols: 3,
      helperText: 'Turn off only for test servers with a self-signed certificate',
    },
    { name: 'timeout', label: 'Connection Timeout (seconds)', type: 'number', default: 30, cols: 3 },

    { name: 'section_fetching', label: 'Fetching Configuration', type: 'section', cols: 1 },
    { name: 'folder', label: 'Mailbox / Folder (IMAP)', type: 'text', default: 'INBOX', cols: 3 },
    { name: 'fetch_interval', label: 'Fetch Interval (minutes)', type: 'number', default: 5, cols: 3 },
    { name: 'fetch_limit', label: 'Emails per Fetch', type: 'number', default: 50, cols: 3 },
    { name: 'last_fetch_date', label: 'Last Fetch Date', type: 'datetime', readOnly: true, cols: 3 },
    { name: 'last_success_date', label: 'Last Successful Fetch', type: 'datetime', readOnly: true, cols: 3 },
    {
      name: 'last_fetch_status', label: 'Last Fetch Status', type: 'selection', readOnly: true, cols: 3,
      options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
    },
    { name: 'last_error', label: 'Last Error', type: 'textarea', readOnly: true, rows: 2, cols: 1 },
  ],
};

const savedPasswordConfig = withSavedPasswordHint(incomingMailServersConfig);

// Labels for the list columns (the form keeps the raw values).
const decorate = (server) => ({
  ...server,
  company_name: server.company_name ?? server.company_id__display ?? null,
  server_type_label: labelOf(SERVER_TYPES, server.server_type),
  encryption_label: labelOf(ENCRYPTIONS, server.encryption),
  last_fetch_status_label: STATUS_LABELS[server.last_fetch_status] || server.last_fetch_status,
});
// Display columns sorted on the server by a model field.
const SORT_FIELDS = { server_type_label: 'server_type', last_fetch_status_label: 'last_fetch_status', encryption_label: 'encryption', company_name: 'company_id' };


function FetchHistoryDialog({ server, open, onClose }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open || !server) return;
    setLoading(true);
    setError(null);
    incomingMailServerService.history(server.id)
      .then((data) => setRows(Array.isArray(data) ? data : []))
      .catch((err) => setError(err.message || 'Failed to load the fetch history.'))
      .finally(() => setLoading(false));
  }, [open, server]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-md)', fontWeight: 700 }}>Fetch History · {server?.name}</DialogTitle>
      <DialogContent dividers>
        {loading && <CircularProgress size={20} />}
        {error && <Typography color="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Typography>}
        {!loading && !error && rows.length === 0 && (
          <Typography sx={{ fontSize: 'var(--font-base)', color: 'text.secondary' }}>This server has not been fetched yet.</Typography>
        )}
        {!loading && rows.length > 0 && (
          <Table size="small">
            <TableHead>
              <TableRow>
                {['Started', 'Trigger', 'Status', 'Downloaded', 'Imported', 'Duplicates', 'Failed', 'Error'].map((h) => (
                  <TableCell key={h} sx={{ fontSize: 'var(--font-sm)', fontWeight: 700 }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((run) => (
                <TableRow key={run.id}>
                  <TableCell sx={{ fontSize: 'var(--font-sm)', whiteSpace: 'nowrap' }}>{formatDateTime(run.started_at)}</TableCell>
                  <TableCell sx={{ fontSize: 'var(--font-sm)' }}>{run.trigger === 'manual' ? 'Fetch Now' : 'Scheduled'}</TableCell>
                  <TableCell sx={{ fontSize: 'var(--font-sm)' }}>{RUN_LABELS[run.status] || run.status}</TableCell>
                  <TableCell sx={{ fontSize: 'var(--font-sm)' }}>{run.fetched_count}</TableCell>
                  <TableCell sx={{ fontSize: 'var(--font-sm)' }}>{run.imported_count}</TableCell>
                  <TableCell sx={{ fontSize: 'var(--font-sm)' }}>{run.duplicate_count}</TableCell>
                  <TableCell sx={{ fontSize: 'var(--font-sm)' }}>{run.failed_count}</TableCell>
                  <TableCell sx={{ fontSize: 'var(--font-sm)', whiteSpace: 'pre-wrap', maxWidth: 260 }}>{run.error || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function IncomingMailServers() {
  const [data, setData] = useState([]); // the records on screen (record navigation in the form)
  const [listError, setListError] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [busyAction, setBusyAction] = useState(null); // 'test' | 'fetch' | 'archive' while it runs
  const [historyOpen, setHistoryOpen] = useState(false);
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const pKey = incomingMailServersConfig.primaryKey;

  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  // One page at a time from the server (POST /records/<table>/search: never the password, only the active
  // company's servers): reloaded when the active company changes.
  const server = useMemo(() => ({
    model: incomingMailServersConfig.chatterModel, mapRecord: decorate, sortFields: SORT_FIELDS,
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
      const fresh = decorate(await incomingMailServerService.getById(record[pKey]));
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

  /** Re-reads one server (after Test / Fetch / Archive) so the form shows the new status. */
  const refreshSelected = async (id) => {
    const fresh = decorate(await incomingMailServerService.getById(id));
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
      server_type: formData.server_type,
      host: formData.host?.trim(),
      port: toNumber(formData.port), // null: the backend uses the standard port
      username: formData.username?.trim(),
      company_id: formData.company_id ? Number(formData.company_id) : null,
      active: Boolean(formData.active),
      is_default: Boolean(formData.is_default),
      encryption: formData.encryption,
      verify_ssl: Boolean(formData.verify_ssl),
      timeout: toNumber(formData.timeout) ?? 30,
      folder: formData.folder?.trim() || 'INBOX',
      fetch_interval: toNumber(formData.fetch_interval) ?? 5,
      fetch_limit: toNumber(formData.fetch_limit) ?? 50,
    };
    // Sent only when typed: on an existing server, no password means "keep the saved one".
    if (formData.password) payload.password = formData.password;

    try {
      const saved = isExisting
        ? await incomingMailServerService.update(selectedRecord[pKey], payload)
        : await incomingMailServerService.create(payload);
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      const nextRecord = savedRecordOf(saved, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(decorate({ ...nextRecord, password: undefined }));
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save the incoming mail server.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this incoming mail server? Emails already imported are kept.')) return;
    try {
      await incomingMailServerService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete the incoming mail server.');
    }
  };

  // ---- Actions on a saved server -------------------------------------------------------------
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
    const result = await incomingMailServerService.testConnection(selectedRecord[pKey]);
    if (result.ok) notify.success(result.message);
    else notify.error(result.message);
  });

  const handleFetch = () => runAction('fetch', async () => {
    try {
      const run = await incomingMailServerService.fetchNow(selectedRecord[pKey]);
      const summary = `${run.imported_count} new email(s) imported, ${run.duplicate_count} duplicate(s)`
        + (run.failed_count ? `, ${run.failed_count} failed` : '');
      if (run.status === 'success') notify.success(`Fetch finished: ${summary}.`);
      else notify.error(`Fetch ${RUN_LABELS[run.status]?.toLowerCase() || run.status}: ${run.error || summary}`);
    } finally {
      await refreshSelected(selectedRecord[pKey]); // status fields changed on the server either way
    }
  });

  const handleArchiveToggle = () => runAction('archive', async () => {
    const active = !selectedRecord.active;
    await incomingMailServerService.update(selectedRecord[pKey], { active });
    await refreshSelected(selectedRecord[pKey]);
    notify.success(active ? 'Server activated.' : MESSAGES.archived);
  });

  useRecordRoute({
    viewMode, selectedRecord, data, onOpen: handleOpenForm, onClose: handleBackToList,
    lookup: (id) => data.find((item) => String(item[pKey]) === String(id)) || (/^\d+$/.test(id) ? { [pKey]: Number(id) } : null),
  });

  const breadcrumbs = [
    { label: 'Settings' },
    { label: 'Incoming Mail Servers', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({ label: selectedRecord ? selectedRecord.name : 'New Incoming Server' });
  }

  if (viewMode === 'form') {
    const isExisting = Boolean(selectedRecord?.[pKey]);
    const busy = Boolean(busyAction);
    const spinner = (name) => (busyAction === name ? <CircularProgress size={12} /> : null);
    const config = selectedRecord?.has_password ? savedPasswordConfig : incomingMailServersConfig;
    return (
      <>
        <DynamicFormView
          statusBarSlot={isExisting ? (
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
              <Button size="small" variant="outlined" disabled={busy} onClick={handleTest} sx={actionButtonSx}
                startIcon={spinner('test') || <CableOutlined sx={{ fontSize: 18 }} />}>
                Test Connection
              </Button>
              <Button size="small" variant="outlined" disabled={busy || !selectedRecord.active} onClick={handleFetch}
                sx={actionButtonSx} startIcon={spinner('fetch') || <CloudDownloadOutlined sx={{ fontSize: 18 }} />}>
                Fetch Now
              </Button>
              <Button size="small" variant="outlined" disabled={busy} onClick={() => setHistoryOpen(true)} sx={actionButtonSx}
                startIcon={<HistoryOutlined sx={{ fontSize: 18 }} />}>
                Fetch History
              </Button>
              <Button size="small" variant="outlined" disabled={busy} onClick={handleArchiveToggle} sx={actionButtonSx}
                startIcon={spinner('archive') || (selectedRecord.active
                  ? <ArchiveOutlined sx={{ fontSize: 18 }} /> : <UnarchiveOutlined sx={{ fontSize: 18 }} />)}>
                {selectedRecord.active ? 'Archive' : 'Activate'}
              </Button>
            </Box>
          ) : null}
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
        {isExisting && (
          <FetchHistoryDialog server={selectedRecord} open={historyOpen} onClose={() => setHistoryOpen(false)} />
        )}
      </>
    );
  }

  return (
    <DynamicListView
      config={incomingMailServersConfig}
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
