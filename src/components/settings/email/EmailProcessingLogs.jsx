import { useState, useEffect, useCallback } from 'react';
import { DynamicListView } from '../../common';
import { navigate } from '../../../navigation/router';
import { useCompany } from '../../../context/CompanyContext';
import { mailAliasService } from '../../../services/resources/mailAliasService';

/**
 * Settings > Technical > Email > Email Processing Logs: what the router decided for every received email
 * (bounce, reply to a record, record created, follow-up, inbox, not routed, error) and why.
 * Read-only; a row opens the email in the Email Logs.
 */
export const STEP_LABELS = {
  bounce: 'Bounce', reply: 'Reply to a record', alias: 'Alias', create: 'Record created', followup: 'Follow-up',
  inbox: 'General inbox', refused: 'Not routed', error: 'Error',
};
const LEVEL_LABELS = { info: 'Info', warning: 'Warning', error: 'Error' };

const config = {
  title: 'Email Processing Logs',
  registryModel: 'mail_processing_log',
  readOnly: true,
  defaultOrderBy: 'created_at',
  defaultOrder: 'desc',
  subtitle: 'How each received email was routed',
  primaryKey: 'id',
  columns: [
    { field: 'created_at', headerName: 'When', width: 150, sortable: true },
    { field: 'level_label', headerName: 'Level', width: 90, type: 'chip', chipColors: { Info: 'default', Warning: 'warning', Error: 'error' } },
    { field: 'step_label', headerName: 'Decision', width: 140, sortable: true },
    { field: 'subject', headerName: 'Email Subject', flex: 1, sortable: true },
    { field: 'email_from', headerName: 'From', flex: 1 },
    { field: 'alias_email', headerName: 'Alias', width: 170 },
    { field: 'record', headerName: 'Record', width: 150 },
    { field: 'details', headerName: 'Details', flex: 2 },
  ],
};

export default function EmailProcessingLogs() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { activeCompanyId } = useCompany();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await mailAliasService.processingLogs({ limit: 1000 });
      setRows((Array.isArray(data) ? data : []).map((log) => ({
        ...log,
        level_label: LEVEL_LABELS[log.level] || log.level,
        step_label: STEP_LABELS[log.step] || log.step,
        record: log.model_name && log.record_id ? `${log.model_name} #${log.record_id}` : '',
      })));
    } catch (err) {
      setError(err.message || 'Failed to load the processing logs.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  return (
    <DynamicListView
      config={config}
      data={rows}
      loading={loading}
      error={error}
      onRowClick={(row) => navigate(['settings', 'email', 'logs', String(row.message_id)])}
      onRefresh={load}
      breadcrumbs={[{ label: 'Settings' }, { label: 'Email Processing Logs' }]}
    />
  );
}
