import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Alert, Autocomplete, Box, Button, Card, Chip, CircularProgress, IconButton, MenuItem, Table, TableBody, TableCell,
  TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import {
  PlayArrowOutlined, PauseCircleOutline, PlayCircleOutline, RefreshOutlined, ScheduleOutlined,
} from '@mui/icons-material';
import useRecordRoute from '../../../navigation/useRecordRoute';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { scheduledActionService } from '../../../services/resources/scheduledActionService';
import { TIME_ZONES, formatDateTime, getUserTimeZone, toDateInputValue, zonedToUtcISO } from '../../../utils/dateTime';
import { actionButtonSx, toNumber } from '../email/mailServerShared';
import { ExecutionDialog, StatusChip, TRIGGERS, formatDuration } from './schedulerShared';

/**
 * Settings > Technical > Automation > Scheduled Actions (Odoo-style; backend: api/scheduled_action.py,
 * SCHEDULER.md).
 *
 * Each action runs one REGISTERED job (chosen from a list; nobody can enter code) on a schedule: a
 * simple "every N minutes / hours / days" or a cron expression, in a time zone. The form explains the
 * schedule in words and shows the next runs while it is edited. Buttons: Run Manually (the same job and
 * safety as a scheduled run; the schedule is not changed) and Activate / Deactivate. Below the form,
 * the execution history; any execution opens with its error and details.
 */

const PRESETS = [
  { key: '1m', label: 'Every 1 minute', number: 1, unit: 'minutes' },
  { key: '5m', label: 'Every 5 minutes', number: 5, unit: 'minutes' },
  { key: '15m', label: 'Every 15 minutes', number: 15, unit: 'minutes' },
  { key: '30m', label: 'Every 30 minutes', number: 30, unit: 'minutes' },
  { key: '1h', label: 'Every 1 hour', number: 1, unit: 'hours' },
  { key: '6h', label: 'Every 6 hours', number: 6, unit: 'hours' },
  { key: '12h', label: 'Every 12 hours', number: 12, unit: 'hours' },
  { key: '1d', label: 'Every day', number: 1, unit: 'days' },
  { key: '1w', label: 'Every week', number: 1, unit: 'weeks' },
];
const UNITS = [
  { value: 'seconds', label: 'Seconds' }, { value: 'minutes', label: 'Minutes' }, { value: 'hours', label: 'Hours' },
  { value: 'days', label: 'Days' }, { value: 'weeks', label: 'Weeks' },
];
const CRON_EXAMPLES = [
  { cron: '*/10 * * * *', label: 'every 10 minutes' },
  { cron: '0 * * * *', label: 'every hour' },
  { cron: '0 2 * * *', label: 'every day at 02:00' },
  { cron: '0 9 * * 1-5', label: 'weekdays at 09:00' },
  { cron: '0 8 * * 1', label: 'Mondays at 08:00' },
  { cron: '0 0 1 * *', label: 'first day of the month' },
];
const fieldProps = { size: 'small', InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { sx: { fontSize: 'var(--font-sm)' } } };
const SCHEDULE_KEYS = ['schedule_type', 'interval_number', 'interval_type', 'cron_expression', 'timezone'];

const presetOf = (data) => {
  if (data.schedule_type === 'cron') return 'cron';
  const found = PRESETS.find((p) => p.number === Number(data.interval_number) && p.unit === data.interval_type);
  return found ? found.key : 'custom';
};

// ------------------------------------------------------------------ date-time input in the user's zone
const timeInUserZone = (value) => new Intl.DateTimeFormat('en-GB', {
  timeZone: getUserTimeZone(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(value));
const toLocalInput = (value) => (value ? `${toDateInputValue(value)}T${timeInUserZone(value)}` : '');
const fromLocalInput = (text) => {
  if (!text) return null;
  const [date, time] = text.split('T');
  return zonedToUtcISO(date, `${time}:00`);
};

// ------------------------------------------------------------------ schedule editor (with live preview)
function ScheduleEditor({ formData, setValues, fieldErrors, disabled, nextEdited, saved }) {
  const [mode, setMode] = useState(() => presetOf(formData));
  const [preview, setPreview] = useState(null);
  const [checking, setChecking] = useState(false);
  // Unchanged schedule of a saved action: its stored next run comes first. Changed: what saving gives.
  const unchanged = Boolean(saved?.id) && SCHEDULE_KEYS.every((k) => String(saved[k] ?? '') === String(formData[k] ?? ''));
  const useStoredNext = nextEdited || unchanged;
  const scheduleKey = SCHEDULE_KEYS.map((k) => formData[k]).join('|') + (useStoredNext ? `|${formData.next_execution_at}` : '');

  useEffect(() => {
    setMode(presetOf(formData));
  }, [formData.id]); // eslint-disable-line react-hooks/exhaustive-deps  (another record was opened)

  useEffect(() => {
    let alive = true;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const result = await scheduledActionService.preview({
          schedule_type: formData.schedule_type || 'interval',
          interval_number: toNumber(formData.interval_number) || 1,
          interval_type: formData.interval_type || 'hours',
          cron_expression: formData.cron_expression || null,
          timezone: formData.timezone || 'UTC',
          next_execution_at: useStoredNext ? formData.next_execution_at || null : null,
        });
        if (alive) setPreview(result);
      } catch (err) {
        if (alive) setPreview({ valid: false, error: err.message });
      } finally {
        if (alive) setChecking(false);
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [scheduleKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (key) => {
    setMode(key);
    if (key === 'cron') {
      setValues({ schedule_type: 'cron', cron_expression: formData.cron_expression || '0 2 * * *' });
    } else if (key === 'custom') {
      setValues({ schedule_type: 'interval' });
    } else {
      const preset = PRESETS.find((p) => p.key === key);
      setValues({ schedule_type: 'interval', interval_number: preset.number, interval_type: preset.unit });
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <TextField select label="Run" value={mode} onChange={(e) => choose(e.target.value)} disabled={disabled}
          sx={{ minWidth: 220 }} {...fieldProps}>
          {PRESETS.map((p) => <MenuItem key={p.key} value={p.key} sx={{ fontSize: 'var(--font-base)' }}>{p.label}</MenuItem>)}
          <MenuItem value="custom" sx={{ fontSize: 'var(--font-base)' }}>Custom interval…</MenuItem>
          <MenuItem value="cron" sx={{ fontSize: 'var(--font-base)' }}>Cron expression (advanced)…</MenuItem>
        </TextField>
        {mode === 'custom' && (
          <>
            <TextField type="number" label="Execute Every" value={formData.interval_number ?? ''} disabled={disabled}
              onChange={(e) => setValues({ interval_number: e.target.value })} sx={{ width: 130 }}
              error={Boolean(fieldErrors.interval_number)} helperText={fieldErrors.interval_number}
              inputProps={{ min: 1 }} {...fieldProps} />
            <TextField select label="Interval Unit" value={formData.interval_type || 'hours'} disabled={disabled}
              onChange={(e) => setValues({ interval_type: e.target.value })} sx={{ width: 150 }} {...fieldProps}>
              {UNITS.map((u) => <MenuItem key={u.value} value={u.value} sx={{ fontSize: 'var(--font-base)' }}>{u.label}</MenuItem>)}
            </TextField>
          </>
        )}
        {mode === 'cron' && (
          <TextField label="Cron Expression" value={formData.cron_expression || ''} disabled={disabled}
            onChange={(e) => setValues({ cron_expression: e.target.value })} sx={{ minWidth: 220, flex: 1 }}
            placeholder="minute hour day month weekday" error={Boolean(fieldErrors.cron_expression)}
            helperText={fieldErrors.cron_expression || 'minute · hour · day of month · month · day of week'}
            InputProps={{ sx: { fontSize: 'var(--font-base)', fontFamily: 'Consolas, Menlo, monospace' } }}
            InputLabelProps={fieldProps.InputLabelProps} size="small" />
        )}
        <Autocomplete
          options={TIME_ZONES} value={formData.timezone || 'UTC'} disableClearable disabled={disabled}
          onChange={(_, value) => setValues({ timezone: value || 'UTC' })} sx={{ width: 240 }}
          renderInput={(params) => (
            <TextField {...params} label="Timezone" size="small" error={Boolean(fieldErrors.timezone)}
              helperText={fieldErrors.timezone || (mode === 'cron' || ['days', 'weeks'].includes(formData.interval_type)
                ? 'Times of day are read in this zone' : ' ')}
              InputProps={{ ...params.InputProps, sx: { fontSize: 'var(--font-base)' } }} InputLabelProps={fieldProps.InputLabelProps} />
          )}
          ListboxProps={{ sx: { fontSize: 'var(--font-base)' } }}
        />
      </Box>
      {mode === 'cron' && (
        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mr: 0.5 }}>Examples:</Typography>
          {CRON_EXAMPLES.map((ex) => (
            <Chip key={ex.cron} size="small" variant="outlined" clickable disabled={disabled}
              label={<span><code>{ex.cron}</code> {ex.label}</span>}
              onClick={() => setValues({ cron_expression: ex.cron })} sx={{ fontSize: 'var(--font-xs)', height: 26 }} />
          ))}
        </Box>
      )}
      <Alert severity={preview && !preview.valid ? 'error' : 'info'} icon={<ScheduleOutlined fontSize="small" />}
        sx={{ py: 0.75, fontSize: 'var(--font-base)', alignItems: 'center' }}>
        {checking && !preview ? 'Checking the schedule…' : preview && !preview.valid ? preview.error : preview && (
          <Box>
            <Box sx={{ fontWeight: 700 }}>{preview.description}</Box>
            <Box sx={{ color: 'var(--text-body)', mt: 0.25 }}>
              {useStoredNext ? 'Next runs' : 'Next runs after saving'}: {preview.next_runs.map((r) => formatDateTime(r)).join(' · ')}
              {' '}<span style={{ color: 'var(--text-muted)' }}>(your time zone: {getUserTimeZone()})</span>
            </Box>
          </Box>
        )}
      </Alert>
    </Box>
  );
}

// ------------------------------------------------------------------ execution history (below the form)
function ExecutionHistory({ actionId, refreshKey, onRunningChange }) {
  const PAGE = 15;
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [opened, setOpened] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await scheduledActionService.logs(actionId, { limit: PAGE, offset: page * PAGE });
      setRows(result.rows);
      setTotal(result.total);
      setError(null);
      onRunningChange?.(result.rows.some((r) => r.status === 'running'));
    } catch (err) {
      setError(err.message || 'The history could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [actionId, page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const cell = { fontSize: 'var(--font-sm)', py: 1.25 };
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <Card variant="outlined" sx={{ mt: 3, borderColor: 'var(--border-color)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', px: 1.5, py: 1, borderBottom: '1px solid var(--border-color)', gap: 1 }}>
        <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: 'var(--text-primary)' }}>Execution History</Typography>
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>{total} execution(s)</Typography>
        <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Button size="small" disabled={page === 0} onClick={() => setPage(page - 1)} sx={{ minWidth: 0, fontSize: 'var(--font-sm)', textTransform: 'none' }}>Newer</Button>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>{page + 1} / {pages}</Typography>
          <Button size="small" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} sx={{ minWidth: 0, fontSize: 'var(--font-sm)', textTransform: 'none' }}>Older</Button>
          <Tooltip title="Refresh"><IconButton size="small" onClick={load}>{loading ? <CircularProgress size={14} /> : <RefreshOutlined sx={{ fontSize: 18 }} />}</IconButton></Tooltip>
        </Box>
      </Box>
      {error && <Alert severity="error" sx={{ m: 1, fontSize: 'var(--font-base)' }}>{error}</Alert>}
      {rows.length === 0 && !loading ? (
        <Typography sx={{ p: 2, fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>This action has not run yet.</Typography>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {['Execution Date', 'Start Time', 'End Time', 'Duration', 'Status', 'Records Processed', 'Trigger', 'Retry', 'Error'].map((h) => (
                  <TableCell key={h} sx={{ ...cell, fontWeight: 700, color: 'var(--text-body)', whiteSpace: 'nowrap' }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} hover onClick={() => setOpened(r)} sx={{ cursor: 'pointer' }}>
                  <TableCell sx={cell}>{toDateInputValue(r.execution_start)}</TableCell>
                  <TableCell sx={cell}>{timeInUserZone(r.execution_start)}</TableCell>
                  <TableCell sx={cell}>{r.execution_end ? timeInUserZone(r.execution_end) : '—'}</TableCell>
                  <TableCell sx={cell}>{formatDuration(r.duration)}</TableCell>
                  <TableCell sx={cell}><StatusChip status={r.status} /></TableCell>
                  <TableCell sx={cell}>{r.records_processed}</TableCell>
                  <TableCell sx={cell}>{TRIGGERS[r.trigger] || r.trigger}{r.triggered_by ? ` (${r.triggered_by})` : ''}</TableCell>
                  <TableCell sx={cell}>{r.retry_number || '—'}</TableCell>
                  <TableCell sx={{ ...cell, color: 'var(--danger-text)', maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.error_message || ''}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
      <ExecutionDialog log={opened} open={Boolean(opened)} onClose={() => setOpened(null)} />
    </Card>
  );
}

// ------------------------------------------------------------------ list and form configuration
const buildConfig = (jobs, { isSystem = false, nextEditedRef, onNextEdited, savedRef }) => ({
  title: 'Scheduled Actions',
  chatterModel: 'scheduled_action',
  subtitle: 'Background jobs ExoBook runs on a schedule',
  primaryKey: 'id',
  createButtonText: 'New Scheduled Action',
  searchFilters: [
    { key: 'active', label: 'Active', group: 'state', domain: { match: 'all', conditions: [{ field: 'active', operator: 'true' }] } },
    { key: 'inactive', label: 'Inactive', group: 'state', domain: { match: 'all', conditions: [{ field: 'active', operator: 'false' }] } },
    { key: 'failed', label: 'Last run failed', group: 'result', domain: { match: 'all', conditions: [{ field: 'last_status', operator: '=', value: 'failed' }] } },
    { key: 'running', label: 'Running now', group: 'result', domain: { match: 'all', conditions: [{ field: 'running_by', operator: 'set' }] } },
  ],
  columns: [
    { field: 'name', headerName: 'Name', flex: 1, sortable: true },
    { field: 'code', headerName: 'Technical Identifier', flex: 1, sortable: true },
    { field: 'schedule_description', headerName: 'Execution Interval', flex: 1, sortable: false },
    { field: 'next_execution_at', headerName: 'Next Execution', width: 150, sortable: true },
    { field: 'last_execution_at', headerName: 'Last Execution', width: 150, sortable: true },
    {
      field: 'last_status', headerName: 'Last Execution Status', width: 150, sortable: true,
      render: (row) => <StatusChip status={row.is_running ? 'running' : row.last_status} />,
    },
    { field: 'active', headerName: 'Active', width: 80, type: 'boolean', sortable: true },
  ],
  formFields: [
    { name: 'section_general', label: 'General Information', type: 'section', cols: 1 },
    { name: 'name', label: 'Name', type: 'text', required: true, cols: 3 },
    {
      name: 'code', label: 'Technical Identifier', type: 'text', required: true, cols: 3, readOnly: isSystem,
      helperText: isSystem ? 'Created by a module: cannot be changed' : 'Unique, e.g. sales.invoice_reminder',
    },
    {
      name: 'handler', label: 'Job to Run', type: 'selection', required: true, cols: 3, readOnly: isSystem,
      options: jobs.map((j) => ({ value: j.key, label: `${j.name} (${j.key})` })),
      helperText: 'Jobs are provided by the ExoBook modules',
    },
    { name: 'description', label: 'Description', type: 'textarea', rows: 2, cols: 1 },
    { name: 'priority', label: 'Priority (lower runs first)', type: 'number', default: 10, cols: 3 },
    { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },

    { name: 'section_schedule', label: 'Scheduling Configuration', type: 'section', cols: 1 },
    {
      name: 'schedule', type: 'custom', cols: 1,
      render: ({ formData, setValues, fieldErrors, disabled }) => (
        <ScheduleEditor formData={formData} setValues={setValues} fieldErrors={fieldErrors} disabled={disabled}
          nextEdited={nextEditedRef.current} saved={savedRef.current} />
      ),
    },
    { name: 'schedule_type', type: 'custom', cols: 1, default: 'interval', invisible: () => true, render: () => null },
    { name: 'interval_number', type: 'custom', cols: 1, default: 1, invisible: () => true, render: () => null },
    { name: 'interval_type', type: 'custom', cols: 1, default: 'hours', invisible: () => true, render: () => null },
    { name: 'cron_expression', type: 'custom', cols: 1, invisible: () => true, render: () => null },
    { name: 'timezone', type: 'custom', cols: 1, default: 'UTC', invisible: () => true, render: () => null },
    {
      name: 'next_execution_at', label: 'Next Execution Date', type: 'custom', cols: 3,
      render: ({ value, onChange, disabled, helperText, error }) => (
        <TextField type="datetime-local" label="Next Execution Date" fullWidth value={toLocalInput(value)}
          disabled={disabled} error={error}
          onChange={(e) => { onNextEdited(); onChange('next_execution_at', fromLocalInput(e.target.value)); }}
          helperText={helperText || 'Empty: calculated from the schedule'}
          InputLabelProps={{ ...fieldProps.InputLabelProps, shrink: true }} InputProps={fieldProps.InputProps} size="small" />
      ),
    },
    { name: 'maximum_retries', label: 'Maximum Retries', type: 'number', default: 3, cols: 3, helperText: 'After a failed scheduled run (0-10)' },
    { name: 'retry_delay_seconds', label: 'First Retry After (seconds)', type: 'number', default: 60, cols: 3, helperText: 'Doubles at each retry' },
    { name: 'timeout_seconds', label: 'Timeout (seconds)', type: 'number', default: 300, cols: 3 },

    { name: 'section_execution', label: 'Execution Information', type: 'section', cols: 1, invisible: (d) => !d.id },
    { name: 'last_execution_at', label: 'Last Execution', type: 'datetime', readOnly: true, cols: 3, invisible: (d) => !d.id },
    {
      name: 'last_status', label: 'Last Execution Status', type: 'custom', cols: 3, invisible: (d) => !d.id,
      render: ({ formData }) => (
        <Box>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 0.5 }}>Last Execution Status</Typography>
          <StatusChip status={formData.is_running ? 'running' : formData.last_status} />
          {formData.last_duration != null && (
            <Typography component="span" sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', ml: 1 }}>
              in {formatDuration(formData.last_duration)}
            </Typography>
          )}
        </Box>
      ),
    },
    { name: 'execution_count', label: 'Total Executions', type: 'number', readOnly: true, cols: 3, invisible: (d) => !d.id },
    { name: 'last_error', label: 'Last Error', type: 'textarea', readOnly: true, rows: 2, cols: 1, invisible: (d) => !d.id || !d.last_error },
    { name: 'is_running', type: 'custom', cols: 1, invisible: () => true, render: () => null },
    { name: 'last_duration', type: 'custom', cols: 1, invisible: () => true, render: () => null },
  ],
});

// A server row (POST /records/scheduled_action/search; models/scheduled_action.py computes the job's name,
// the schedule in words and whether it runs now) shaped like the API's view.
const fromServer = (row) => ({ ...row, is_running: Boolean(row.running_now) });

// ------------------------------------------------------------------ the screen
export default function ScheduledActions() {
  const [data, setData] = useState([]); // the records on screen (record navigation in the form)
  const [jobs, setJobs] = useState(null);
  const [listError, setListError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const server = useMemo(() => ({ model: 'scheduled_action', mapRecord: fromServer, reloadKey }), [reloadKey]);
  const [warnings, setWarnings] = useState([]);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [busyAction, setBusyAction] = useState(null);
  const [historyKey, setHistoryKey] = useState(0);
  const [historyRunning, setHistoryRunning] = useState(false);
  const nextEditedRef = useRef(false);
  const savedRef = useRef(null); // the open record as saved (the schedule preview compares with it)
  savedRef.current = selectedRecord;
  const notify = useNotify();

  // The registered jobs (form) once; the scheduler's health check with every reload of the list.
  useEffect(() => {
    scheduledActionService.jobs()
      .then((registered) => setJobs(registered))
      .catch((err) => {
        setListError(err.message || 'Failed to load the scheduled jobs.');
        setJobs([]);
      });
  }, []);

  useEffect(() => {
    let alive = true;
    scheduledActionService.status() // the list still works without the health check
      .then((status) => alive && setWarnings(status?.warnings || []))
      .catch(() => {});
    return () => { alive = false; };
  }, [reloadKey]);

  // The list shows next / last runs that change on their own: refresh it every 30 s while it is shown.
  useEffect(() => {
    if (viewMode !== 'list') return undefined;
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [viewMode, refresh]);

  const configs = useMemo(() => {
    if (!jobs) return null;
    const onNextEdited = () => { nextEditedRef.current = true; };
    return {
      regular: buildConfig(jobs, { nextEditedRef, onNextEdited, savedRef }),
      system: buildConfig(jobs, { isSystem: true, nextEditedRef, onNextEdited, savedRef }),
    };
  }, [jobs]);

  const refreshSelected = useCallback(async (id) => {
    const fresh = await scheduledActionService.getById(id);
    setSelectedRecord(fresh);
    setHistoryKey((k) => k + 1);
    return fresh;
  }, []);

  // While the open action runs, follow it every 3 s.
  const runningNow = Boolean(selectedRecord?.is_running) || historyRunning;
  useEffect(() => {
    if (viewMode !== 'form' || !selectedRecord?.id || !runningNow) return undefined;
    const timer = setInterval(() => refreshSelected(selectedRecord.id).catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [viewMode, selectedRecord?.id, runningNow, refreshSelected]);

  // The form shows the action as the API returns it (a record opened by its URL may not be on the page).
  const openRequest = useRef(0);
  const handleBackToList = () => {
    openRequest.current += 1;
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
    refresh();
  };

  const handleOpenForm = async (record = null) => {
    const request = ++openRequest.current;
    nextEditedRef.current = false;
    setFormError(null);
    setFieldErrors({});
    setHistoryRunning(false);
    if (!record?.id) {
      setSelectedRecord(record);
      setViewMode('form');
      return;
    }
    try {
      const fresh = await scheduledActionService.getById(record.id);
      if (request !== openRequest.current) return;
      setSelectedRecord(fresh);
      setViewMode('form');
    } catch (err) {
      if (request !== openRequest.current) return;
      notify.error(err.message || 'Failed to load the scheduled action.');
      handleBackToList();
    }
  };

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});
    const isExisting = Boolean(selectedRecord?.id);
    const payload = {
      name: formData.name?.trim(),
      description: formData.description?.trim() || null,
      active: Boolean(formData.active),
      priority: toNumber(formData.priority) ?? 10,
      schedule_type: formData.schedule_type || 'interval',
      interval_number: toNumber(formData.interval_number) ?? 1,
      interval_type: formData.interval_type || 'hours',
      cron_expression: formData.schedule_type === 'cron' ? formData.cron_expression?.trim() || null : null,
      timezone: formData.timezone || 'UTC',
      maximum_retries: toNumber(formData.maximum_retries) ?? 3,
      retry_delay_seconds: toNumber(formData.retry_delay_seconds) ?? 60,
      timeout_seconds: toNumber(formData.timeout_seconds) ?? 300,
    };
    if (!selectedRecord?.is_system) {
      payload.code = formData.code?.trim();
      payload.handler = formData.handler;
    }
    // Only a date the user entered is sent; otherwise the backend calculates it from the schedule.
    if (nextEditedRef.current && formData.next_execution_at) payload.next_execution_at = formData.next_execution_at;

    try {
      const saved = isExisting
        ? await scheduledActionService.update(selectedRecord.id, payload)
        : await scheduledActionService.create(payload);
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      nextEditedRef.current = false;
      const nextRecord = savedRecordOf(saved, payload, selectedRecord);
      if (nextRecord?.id) await refreshSelected(nextRecord.id).catch(() => setSelectedRecord(nextRecord));
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save the scheduled action.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    const record = data.find((r) => r.id === id);
    if (record?.is_system) {
      notify.error(`'${record.name}' was created by a module and cannot be deleted. Deactivate it instead.`);
      return;
    }
    if (!window.confirm('Delete this scheduled action and its execution history?')) return;
    try {
      await scheduledActionService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete the scheduled action.');
    }
  };

  const runNow = async (record) => {
    setBusyAction(`run-${record.id}`);
    try {
      const result = await scheduledActionService.run(record.id);
      const status = result.log?.status;
      if (!result.finished || status === 'success' || status === 'skipped') notify.success(result.message);
      else notify.error(result.message);
      if (viewMode === 'list') refresh();
      if (selectedRecord?.id === record.id) {
        setSelectedRecord(result.action);
        setHistoryKey((k) => k + 1);
      }
    } catch (err) {
      notify.error(err.message || 'The action could not be run.');
    } finally {
      setBusyAction(null);
    }
  };

  const toggleActive = async () => {
    setBusyAction('toggle');
    try {
      const fresh = selectedRecord.active
        ? await scheduledActionService.deactivate(selectedRecord.id)
        : await scheduledActionService.activate(selectedRecord.id);
      setSelectedRecord(fresh);
      notify.success(fresh.active ? 'Scheduled action activated.' : 'Scheduled action deactivated: it will not run on its schedule.');
    } catch (err) {
      notify.error(err.message || 'The action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  useRecordRoute({
    viewMode, selectedRecord, data, onOpen: handleOpenForm, onClose: handleBackToList,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || (/^\d+$/.test(id) ? { id: Number(id) } : null),
  });

  if (!configs) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={24} sx={{ color: 'var(--color-primary)' }} /></Box>;
  }

  const breadcrumbs = [
    { label: 'Settings' },
    { label: 'Scheduled Actions', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];

  if (viewMode === 'form') {
    const isExisting = Boolean(selectedRecord?.id);
    const busy = Boolean(busyAction);
    const running = Boolean(selectedRecord?.is_running);
    const job = jobs.find((j) => j.key === selectedRecord?.handler);
    return (
      <DynamicFormView
        statusBarSlot={isExisting ? (
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
            {running && <StatusChip status="running" />}
            <Button size="small" variant="contained" disabled={busy || running} onClick={() => runNow(selectedRecord)}
              sx={{ ...actionButtonSx, color: 'var(--text-inverse)', bgcolor: 'var(--color-primary)', '&:hover': { bgcolor: 'var(--color-primary-dark)' } }}
              startIcon={busyAction === `run-${selectedRecord.id}` ? <CircularProgress size={12} color="inherit" /> : <PlayArrowOutlined sx={{ fontSize: 18 }} />}>
              Run Manually
            </Button>
            <Button size="small" variant="outlined" disabled={busy} onClick={toggleActive} sx={actionButtonSx}
              startIcon={busyAction === 'toggle' ? <CircularProgress size={12} /> : (selectedRecord.active
                ? <PauseCircleOutline sx={{ fontSize: 18 }} /> : <PlayCircleOutline sx={{ fontSize: 18 }} />)}>
              {selectedRecord.active ? 'Deactivate' : 'Activate'}
            </Button>
          </Box>
        ) : null}
        config={selectedRecord?.is_system ? configs.system : configs.regular}
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        loading={formLoading}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={handleBackToList}
      >
        {isExisting && !selectedRecord.handler_registered && (
          <Alert severity="warning" sx={{ mt: 2, fontSize: 'var(--font-base)' }}>
            The job <code>{selectedRecord.handler}</code> is not registered any more (its module may have been removed).
            This action fails until it is deactivated or given another job.
          </Alert>
        )}
        {isExisting && job?.description && job.description !== selectedRecord.description && (
          <Typography sx={{ mt: 2, fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>
            <b>{job.name}</b>: {job.description}
          </Typography>
        )}
        {isExisting && (
          <ExecutionHistory actionId={selectedRecord.id} refreshKey={historyKey} onRunningChange={setHistoryRunning} />
        )}
      </DynamicFormView>
    );
  }

  const listConfig = {
    ...configs.regular,
    columns: [
      ...configs.regular.columns,
      {
        field: 'run', headerName: 'Actions', width: 120,
        render: (row) => (
          <Button size="small" variant="outlined" disabled={Boolean(busyAction) || row.is_running}
            onClick={(e) => { e.stopPropagation(); runNow(row); }} sx={{ ...actionButtonSx, height: 26 }}
            startIcon={busyAction === `run-${row.id}` ? <CircularProgress size={10} /> : <PlayArrowOutlined sx={{ fontSize: 16 }} />}>
            Run Now
          </Button>
        ),
      },
    ],
  };
  return (
    <Box>
      {warnings.map((w) => (
        <Alert key={w} severity="warning" sx={{ mb: 1, fontSize: 'var(--font-base)' }}>{w}</Alert>
      ))}
      <DynamicListView
        config={listConfig}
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
    </Box>
  );
}
