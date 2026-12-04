import { useState, useEffect, useCallback } from 'react';
import { Box } from '@mui/material';
import { DynamicListView } from '../../common';
import { navigate } from '../../../navigation/router';
import { scheduledActionService } from '../../../services/resources/scheduledActionService';
import { ExecutionDialog, StatusChip, TRIGGERS, formatDuration } from './schedulerShared';

/**
 * Settings > Technical > Automation > Execution Logs: every execution of every scheduled action, newest
 * first (backend: GET /scheduled_action_log/view/all). Read-only; a row opens the execution with its
 * error and details, and from there its scheduled action.
 */
const LIST_LIMIT = 1000;

const config = {
  title: 'Execution Logs',
  registryModel: 'scheduled_action_log',
  subtitle: 'Every run of the scheduled actions',
  primaryKey: 'id',
  readOnly: true,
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
    { field: 'action_code', headerName: 'Technical Identifier', flex: 1, sortable: true },
    { field: 'trigger_label', headerName: 'Trigger', width: 120, sortable: true },
    { field: 'status', headerName: 'Status', width: 110, sortable: true, render: (row) => <StatusChip status={row.status} /> },
    { field: 'duration_label', headerName: 'Duration', width: 90 },
    { field: 'records_processed', headerName: 'Records', width: 80, sortable: true },
    { field: 'retry_number', headerName: 'Retry', width: 70, sortable: true },
    { field: 'error_message', headerName: 'Error', flex: 1.5 },
  ],
};

const decorate = (log) => ({
  ...log,
  trigger_label: `${TRIGGERS[log.trigger] || log.trigger}${log.triggered_by ? ` (${log.triggered_by})` : ''}`,
  duration_label: formatDuration(log.duration),
});

export default function ScheduledActionLogs() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [opened, setOpened] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { rows } = await scheduledActionService.allLogs({ limit: LIST_LIMIT });
      setData(rows.map(decorate));
    } catch (err) {
      setError(err.message || 'Failed to load the execution logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box>
      <DynamicListView
        config={config}
        data={data}
        loading={loading}
        error={error}
        onRowClick={(row) => setOpened(row)}
        onRefresh={load}
        breadcrumbs={[{ label: 'Settings' }, { label: 'Execution Logs' }]}
      />
      <ExecutionDialog
        log={opened} open={Boolean(opened)} onClose={() => setOpened(null)}
        onOpenAction={(id) => { setOpened(null); navigate(['settings', 'automation', 'scheduled-actions', String(id)]); }}
      />
    </Box>
  );
}
