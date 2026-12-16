import { useState, useCallback, useMemo } from 'react';
import { Box } from '@mui/material';
import { DynamicListView } from '../../common';
import { navigate } from '../../../navigation/router';
import { scheduledActionService } from '../../../services/resources/scheduledActionService';
import { ExecutionDialog, StatusChip, TRIGGERS, formatDuration } from './schedulerShared';

/**
 * Settings > Technical > Automation > Execution Logs: every execution of every scheduled action, newest
 * first. The list loads one page at a time from the generic search (POST /records/scheduled_action_log/search);
 * search, filters, sorting and grouping run on the server. Read-only; a row opens the execution with its
 * error and details (loaded by id: GET /scheduled_action_log/view/{id}), and from there its scheduled action.
 */
// Columns loaded per row (not the long execution details: the dialog loads them).
const LOG_FIELDS = [
  'scheduled_action_id', 'action_code', 'trigger', 'status', 'execution_start', 'execution_end', 'duration',
  'records_processed', 'retry_number', 'error_message', 'worker', 'create_uid',
];
const SORT_FIELDS = { action_name: 'scheduled_action_id', trigger_label: 'trigger', duration_label: 'duration' };

const config = {
  title: 'Execution Logs',
  registryModel: 'scheduled_action_log',
  subtitle: 'Every run of the scheduled actions',
  primaryKey: 'id',
  readOnly: true,
  defaultOrderBy: 'execution_start',
  defaultOrder: 'desc',
  searchFilters: [
    { key: 'failed', label: 'Failed', group: 'status', domain: { match: 'all', conditions: [{ field: 'status', operator: '=', value: 'failed' }] } },
    { key: 'success', label: 'Successful', group: 'status', domain: { match: 'all', conditions: [{ field: 'status', operator: '=', value: 'success' }] } },
    { key: 'running', label: 'Running', group: 'status', domain: { match: 'all', conditions: [{ field: 'status', operator: '=', value: 'running' }] } },
    { key: 'manual', label: 'Run Manually', group: 'trigger', domain: { match: 'all', conditions: [{ field: 'trigger', operator: '=', value: 'manual' }] } },
    { key: 'retry', label: 'Retries', group: 'trigger', domain: { match: 'all', conditions: [{ field: 'trigger', operator: '=', value: 'retry' }] } },
  ],
  columns: [
    { field: 'execution_start', headerName: 'Started', width: 150, sortable: true },
    { field: 'action_name', headerName: 'Scheduled Action', flex: 1, sortable: true },
    { field: 'action_code', headerName: 'Technical Identifier', flex: 1, sortable: false },
    { field: 'trigger_label', headerName: 'Trigger', width: 120, sortable: true },
    { field: 'status', headerName: 'Status', width: 110, sortable: true, render: (row) => <StatusChip status={row.status} /> },
    { field: 'duration_label', headerName: 'Duration', width: 90, sortable: true },
    { field: 'records_processed', headerName: 'Records', width: 80, sortable: true },
    { field: 'retry_number', headerName: 'Retry', width: 70, sortable: true },
    { field: 'error_message', headerName: 'Error', flex: 1.5 },
  ],
};

/** A server row shaped like the API's log view (action name, who triggered it) and for the columns. */
const decorate = (row) => {
  const triggeredBy = row.create_uid__display || null;
  return {
    ...row,
    action_name: row.scheduled_action_id__display || null,
    triggered_by: triggeredBy,
    trigger_label: `${TRIGGERS[row.trigger] || row.trigger}${triggeredBy ? ` (${triggeredBy})` : ''}`,
    duration_label: formatDuration(row.duration),
  };
};

export default function ScheduledActionLogs() {
  const [error, setError] = useState(null);
  const [opened, setOpened] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const server = useMemo(() => ({
    model: 'scheduled_action_log', fields: LOG_FIELDS, mapRecord: decorate, sortFields: SORT_FIELDS, reloadKey,
  }), [reloadKey]);

  // The dialog shows the execution with its details (not loaded with the list).
  const openLog = async (row) => {
    setOpened(row);
    try {
      const full = await scheduledActionService.log(row.id);
      setOpened((current) => (current?.id === row.id ? { ...row, ...full } : current));
    } catch (err) {
      setError(err.message || 'Failed to load the execution.');
    }
  };

  return (
    <Box>
      <DynamicListView
        config={config}
        server={server}
        error={error}
        onRowClick={openLog}
        onRefresh={refresh}
        breadcrumbs={[{ label: 'Settings' }, { label: 'Execution Logs' }]}
      />
      <ExecutionDialog
        log={opened} open={Boolean(opened)} onClose={() => setOpened(null)}
        onOpenAction={(id) => { setOpened(null); navigate(['settings', 'automation', 'scheduled-actions', String(id)]); }}
      />
    </Box>
  );
}
