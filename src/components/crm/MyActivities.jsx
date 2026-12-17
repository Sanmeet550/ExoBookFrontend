import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CircularProgress, Link, Typography } from '@mui/material';
import AppBreadcrumbs from '../AppBreadcrumbs';
import { ActivityDialog, ActivityRow } from '../common/ActivityPanel';
import { activityService, STATE_COLORS } from '../../services/resources/activityService';
import { crmService } from '../../services/resources/crmService';
import { navigate } from '../../navigation/router';
import { useCompany } from '../../context/CompanyContext';

/**
 * CRM > My Activities: the signed-in user's planned activities on leads and opportunities of the active
 * company, soonest first, in three groups: Overdue (red), Today (amber), Planned (green).
 * Mark Done / Edit / Cancel work as in the record's chatter; the record's name opens it.
 * Backend: GET /activities/my?model_name=crm_lead&today=...
 */
const GROUPS = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'planned', label: 'Planned' },
];

export default function MyActivities() {
  const { activeCompanyId } = useCompany();
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState(null); // null = all
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [scheduleNext, setScheduleNext] = useState(null); // { model, recordId } after "Done & Schedule Next"

  const load = useCallback(async () => {
    try {
      setData(await activityService.my({ model: 'crm_lead' }));
      setError(null);
    } catch (err) {
      setError(err.message || 'Could not load your activities.');
    }
  }, []);
  useEffect(() => { load(); }, [load, activeCompanyId]);

  const run = async (action) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message || 'The action could not be completed.');
    }
    await load();
  };

  const openRecord = async (activity) => {
    try {
      const lead = await crmService.getById(activity.record_id);
      navigate(['crm', lead.type === 'opportunity' ? 'opportunities' : 'leads', String(activity.record_id)]);
    } catch (err) {
      setError(err.message || 'This record cannot be opened.');
    }
  };

  const counts = data?.counts || { overdue: 0, today: 0, planned: 0 };
  const total = counts.overdue + counts.today + counts.planned;
  const groups = GROUPS.filter((group) => !filter || filter === group.key)
    .map((group) => ({ ...group, items: (data?.activities || []).filter((a) => a.state === group.key) }))
    .filter((group) => group.items.length > 0);

  const chip = (key, label, count) => {
    const active = filter === key;
    const colors = STATE_COLORS[key];
    return (
      <Button key={label} size="small" variant={active ? 'contained' : 'outlined'} onClick={() => setFilter(key)}
        sx={{ height: 28, fontSize: '0.75rem', textTransform: 'none', fontWeight: 600,
          ...(active
            ? { bgcolor: colors?.color || '#262755', '&:hover': { bgcolor: colors?.color || '#262755' } }
            : { color: colors?.color || '#475569', borderColor: colors?.border || '#CBD5E1', bgcolor: colors?.bg || '#FFFFFF' }) }}>
        {label} <Box component="span" sx={{ ml: 0.75, fontWeight: 700 }}>{count}</Box>
      </Button>
    );
  };

  return (
    <Box sx={{ p: 2 }}>
      <AppBreadcrumbs items={[{ label: 'CRM' }, { label: 'My Activities' }]} />
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', my: 1.5 }}>
        {chip(null, 'All', total)}
        {GROUPS.map((group) => chip(group.key, group.label, counts[group.key]))}
      </Box>
      {error && <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setError(null)}>{error}</Alert>}
      {!data && !error && <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress size={22} /></Box>}
      {data && groups.length === 0 && (
        <Card sx={{ p: 4, textAlign: 'center', border: '1px solid #E2E8F0', boxShadow: 'none' }}>
          <Typography sx={{ fontSize: '0.875rem', color: '#64748B' }}>
            {total === 0 ? 'No activities planned for you. Schedule one from a lead or opportunity.' : 'Nothing in this group.'}
          </Typography>
        </Card>
      )}
      {groups.map((group) => (
        <Card key={group.key} sx={{ mb: 1.5, px: 2, py: 1, border: '1px solid #E2E8F0', boxShadow: 'none' }}>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: STATE_COLORS[group.key].color, textTransform: 'uppercase', letterSpacing: 0.3, py: 0.5 }}>
            {group.label} ({group.items.length})
          </Typography>
          {group.items.map((activity) => (
            <ActivityRow key={activity.id} activity={activity}
              title={(
                <Link component="button" underline="hover" onClick={() => openRecord(activity)}
                  sx={{ fontSize: '0.8125rem', fontWeight: 700, color: '#262755', textAlign: 'left' }}>
                  {activity.res_name || `#${activity.record_id}`}
                </Link>
              )}
              onDone={(item, feedback, next) => run(async () => {
                await activityService.done(item.id, feedback);
                if (next) setScheduleNext({ model: item.model_name, recordId: item.record_id });
              })}
              onEdit={(item) => setEditing(item)}
              onCancel={(item) => {
                if (window.confirm(`Cancel "${item.label}"? It is removed without a trace in the history.`)) {
                  run(() => activityService.cancel(item.id));
                }
              }}
            />
          ))}
        </Card>
      ))}
      <ActivityDialog open={Boolean(editing)} onClose={() => setEditing(null)} activity={editing}
        model={editing?.model_name} recordId={editing?.record_id} onSaved={load} />
      <ActivityDialog open={Boolean(scheduleNext)} onClose={() => setScheduleNext(null)}
        model={scheduleNext?.model} recordId={scheduleNext?.recordId} onSaved={load} />
    </Box>
  );
}
