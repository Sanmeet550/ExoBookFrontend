import { useCallback, useMemo, useState } from 'react';
import { DynamicListView } from '../common';
import { SLA_CHIP_COLORS, SLA_STATUS_LABELS } from './helpdeskConfig';
import { formatDateTime as formatInZone } from '../../utils/dateTime';

const formatDateTime = (value) => formatInZone(value, '—');

const slaStatusConfig = {
  title: 'SLA Status',
  primaryKey: 'id',
  modelName: 'helpdesk_sla_status',
  registryModel: 'helpdesk_sla_status',
  defaultOrderBy: 'id',
  defaultOrder: 'desc',
  columns: [
    { field: 'ticket_name', headerName: 'Ticket', width: 110, sortable: true },
    { field: 'ticket_subject', headerName: 'Subject', flex: 1.4, sortable: false },
    { field: 'policy_name', headerName: 'SLA Policy', flex: 1, sortable: true },
    { field: 'response_due', headerName: 'Response Deadline', width: 160, sortable: true },
    { field: 'resolution_due', headerName: 'Resolution Deadline', width: 160, sortable: true },
    { field: 'status_label', headerName: 'Status', width: 110, sortable: true, type: 'chip', chipColors: SLA_CHIP_COLORS },
  ],
};

/** A server row (POST /records/helpdesk_sla_status/search) shaped for the columns. */
const toRow = (record) => ({
  ...record,
  ticket_name: record.ticket_id__display || `#${record.ticket_id}`,
  policy_name: record.policy_id__display || '—',
  response_due: formatDateTime(record.response_deadline),
  resolution_due: formatDateTime(record.resolution_deadline),
  status_label: SLA_STATUS_LABELS[record.status] || record.status,
});

const SORT_FIELDS = {
  ticket_name: 'ticket_id', policy_name: 'policy_id', response_due: 'response_deadline',
  resolution_due: 'resolution_deadline', status_label: 'status',
};

/**
 * SLA Status (read-only): the state of every SLA policy applied to a ticket.
 * Statuses are calculated by the backend SLA engine and cannot be edited here. The list loads one page
 * at a time from the server (the tickets the user's Helpdesk role lets them see).
 */
export default function SlaStatusList({ onOpenTicket }) {
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const server = useMemo(() => ({
    model: 'helpdesk_sla_status', mapRecord: toRow, sortFields: SORT_FIELDS, reloadKey,
  }), [reloadKey]);

  return (
    <DynamicListView
      config={slaStatusConfig}
      server={server}
      onRowClick={(record) => onOpenTicket?.(record.ticket_id)}
      onRefresh={refresh}
      breadcrumbs={[{ label: 'Helpdesk' }, { label: 'Configuration' }, { label: 'SLA Status' }]}
    />
  );
}
