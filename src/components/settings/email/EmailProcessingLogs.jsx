import { useState, useCallback, useMemo } from 'react';
import { DynamicListView } from '../../common';
import { navigate } from '../../../navigation/router';
import { useCompany } from '../../../context/CompanyContext';

/**
 * Settings > Technical > Email > Email Processing Logs: what the router decided for every received email
 * (bounce, reply to a record, record created, follow-up, inbox, not routed, error) and why.
 * Read-only; a row opens the email in the Email Logs. The list loads one page at a time from the generic search
 * (POST /records/mail_processing_log/search: administrators; the email's subject, sender, record and the
 * alias come with each row, api/mail_alias.py).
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
    { field: 'level_label', headerName: 'Level', width: 90, sortable: true, type: 'chip', chipColors: { Info: 'default', Warning: 'warning', Error: 'error' } },
    { field: 'step_label', headerName: 'Decision', width: 140, sortable: true },
    { field: 'subject', headerName: 'Email Subject', flex: 1, sortable: false },
    { field: 'email_from', headerName: 'From', flex: 1 },
    { field: 'alias_email', headerName: 'Alias', width: 170 },
    { field: 'record', headerName: 'Record', width: 150 },
    { field: 'details', headerName: 'Details', flex: 2 },
  ],
};

const SORT_FIELDS = { level_label: 'level', step_label: 'step' };

const toRow = (log) => ({
  ...log,
  level_label: LEVEL_LABELS[log.level] || log.level,
  step_label: STEP_LABELS[log.step] || log.step,
  record: log.model_name && log.record_id ? `${log.model_name} #${log.record_id}` : '',
});

export default function EmailProcessingLogs() {
  const { activeCompanyId } = useCompany();
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const server = useMemo(() => ({
    model: 'mail_processing_log', mapRecord: toRow, sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [reloadKey, activeCompanyId]);

  return (
    <DynamicListView
      config={config}
      server={server}
      onRowClick={(row) => navigate(['settings', 'email', 'logs', String(row.message_id)])}
      onRefresh={refresh}
      breadcrumbs={[{ label: 'Settings' }, { label: 'Email Processing Logs' }]}
    />
  );
}
