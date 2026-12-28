import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField,
  Tooltip, Typography,
} from '@mui/material';
import {
  CheckCircleOutline, CloseOutlined, EditOutlined, EmailOutlined, EventOutlined, PhoneOutlined, TaskAltOutlined,
} from '@mui/icons-material';
import Many2oneField from './Many2oneField';
import { activityService, deadlineState, deadlineText, STATE_COLORS } from '../../services/resources/activityService';
import { formatDate, todayInUserZone } from '../../utils/dateTime';
import { useAuth } from '../../context/AuthContext';

/**
 * Planned activities of a record (backend: services/mail_activity.py), shown in the chatter above the timeline.
 *
 * - Each activity: its type, summary, due date (red overdue, amber today, green later), assignee and note.
 * - Mark Done asks for optional feedback, writes "<type> done" to the timeline and removes the activity;
 *   "Done & Schedule Next" opens a new one straight away. Edit and Cancel (no trace) too.
 * - ActivityDialog schedules or edits one: type, summary, due date (default from the type), assignee, note.
 */
export const CATEGORY_ICONS = {
  call: PhoneOutlined,
  meeting: EventOutlined,
  email: EmailOutlined,
  todo: TaskAltOutlined,
};
export const ActivityIcon = ({ category, ...props }) => {
  const Icon = CATEGORY_ICONS[category] || TaskAltOutlined;
  return <Icon {...props} />;
};

const smallButton = { height: 32, fontSize: 'var(--font-sm)', textTransform: 'none' };
const fieldProps = { size: 'small', fullWidth: true, InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };

const addDays = (day, days) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (Number(days) || 0));
  return date.toISOString().slice(0, 10);
};

// ---------------------------------------------------------------- schedule / edit
export function ActivityDialog({ open, onClose, model, recordId, activity = null, initialCategory = null, onSaved }) {
  const { user: currentUser } = useAuth();
  const [types, setTypes] = useState([]);
  const [values, setValues] = useState(null);
  const [dateTouched, setDateTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const editing = Boolean(activity?.id);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setError(null);
    setFieldErrors({});
    setDateTouched(editing);
    activityService.types().then((list) => {
      if (cancelled) return;
      setTypes(list);
      if (editing) {
        setValues({
          activity_type_id: activity.activity_type_id, summary: activity.summary || '', note: activity.note || '',
          date_deadline: activity.date_deadline, user_id: activity.user_id, user_name: activity.user_name,
        });
        return;
      }
      const first = list.find((t) => t.category === initialCategory) || list[0];
      setValues({
        activity_type_id: first?.id || '', summary: first?.default_summary || '', note: '',
        date_deadline: addDays(todayInUserZone(), first?.default_days), user_id: currentUser?.id || '',
        user_name: currentUser?.name || '',
      });
    }).catch((err) => !cancelled && setError(err.message || 'Could not load the activity types.'));
    return () => { cancelled = true; };
  }, [open, editing, activity, initialCategory, currentUser]);

  const pickType = (type) => setValues((prev) => ({
    ...prev,
    activity_type_id: type.id,
    // a new activity follows the type's defaults until the user changes the date / summary
    date_deadline: dateTouched ? prev.date_deadline : addDays(todayInUserZone(), type.default_days),
    summary: prev.summary || type.default_summary || '',
  }));

  const save = async () => {
    setSaving(true);
    setError(null);
    setFieldErrors({});
    const payload = {
      activity_type_id: Number(values.activity_type_id),
      summary: values.summary.trim() || null,
      note: values.note.trim() || null,
      date_deadline: values.date_deadline || null,
      user_id: values.user_id ? Number(values.user_id) : null,
    };
    try {
      const saved = editing
        ? await activityService.update(activity.id, payload)
        : await activityService.schedule(model, recordId, payload);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err.message || 'The activity could not be saved.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const ready = values && values.activity_type_id && values.date_deadline && values.user_id;
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 700, color: 'var(--color-primary)', pb: 1 }}>
        {editing ? 'Edit Activity' : 'Schedule Activity'}
      </DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        {!values && !error && <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={20} /></Box>}
        {values && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
            <Box>
              <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 0.5 }}>Activity Type</Typography>
              <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                {types.map((type) => {
                  const active = Number(values.activity_type_id) === type.id;
                  return (
                    <Button key={type.id} size="small" variant={active ? 'contained' : 'outlined'} onClick={() => pickType(type)}
                      startIcon={<ActivityIcon category={type.category} sx={{ fontSize: 'var(--font-lg) !important' }} />}
                      sx={{ ...smallButton, height: 36, ...(active
                        ? { bgcolor: 'var(--color-primary)', '&:hover': { bgcolor: 'var(--color-primary-dark)' } }
                        : { color: 'var(--text-body)', borderColor: 'var(--border-strong)' }) }}>
                      {type.name}
                    </Button>
                  );
                })}
              </Box>
              {fieldErrors.activity_type_id && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'error.main', mt: 0.5 }}>{fieldErrors.activity_type_id}</Typography>}
            </Box>
            <TextField {...fieldProps} label="Summary" placeholder="e.g. Discuss the proposal" value={values.summary}
              onChange={(e) => setValues((prev) => ({ ...prev, summary: e.target.value }))} inputProps={{ maxLength: 255 }} />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
              <TextField {...fieldProps} type="date" label="Due Date" required value={values.date_deadline}
                error={Boolean(fieldErrors.date_deadline)} helperText={fieldErrors.date_deadline}
                onChange={(e) => { setDateTouched(true); setValues((prev) => ({ ...prev, date_deadline: e.target.value })); }} />
              <Box sx={{ minWidth: 0 }}>
                <Many2oneField label="Assigned to" model="users" required value={values.user_id}
                  selectedLabel={values.user_name}
                  onChange={(id, option) => setValues((prev) => ({ ...prev, user_id: id, user_name: option?.label || '' }))}
                  error={Boolean(fieldErrors.user_id)} helperText={fieldErrors.user_id} />
              </Box>
            </Box>
            <TextField {...fieldProps} label="Note" multiline minRows={3} value={values.note}
              onChange={(e) => setValues((prev) => ({ ...prev, note: e.target.value }))} />
          </Box>
        )}
        {error && <Alert severity="error" sx={{ mt: 1.5, py: 0.75, fontSize: 'var(--font-sm)' }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button size="small" onClick={onClose} disabled={saving} sx={{ ...smallButton, color: 'var(--text-secondary)' }}>Discard</Button>
        <Button size="small" variant="contained" onClick={save} disabled={!ready || saving}
          startIcon={saving ? <CircularProgress size={12} color="inherit" /> : null}
          sx={{ ...smallButton, bgcolor: 'var(--color-primary)', '&:hover': { bgcolor: 'var(--color-primary-dark)' } }}>
          {editing ? 'Save' : 'Schedule'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------- one planned activity
// title: shown before the activity (e.g. the record's name, as a link, in My Activities)
export function ActivityRow({ activity, onDone, onEdit, onCancel, title = null }) {
  const [feedback, setFeedback] = useState(null); // null = closed; text = the Mark Done box is open
  const [busy, setBusy] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const state = deadlineState(activity.date_deadline);
  const colors = STATE_COLORS[state] || STATE_COLORS.planned;

  const finish = async (scheduleNext) => {
    setBusy(true);
    try {
      await onDone(activity, feedback, scheduleNext);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ display: 'flex', gap: 1, py: 1, borderBottom: '1px solid var(--bg-subtle)', '&:last-of-type': { borderBottom: 'none' } }}>
      <Box sx={{ width: 26, height: 26, borderRadius: '50%', bgcolor: colors.bg, border: `1px solid ${colors.border}`, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.color }}>
        <ActivityIcon category={activity.category} sx={{ fontSize: 'var(--font-md)' }} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {title}
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, flexWrap: 'wrap' }}>
          <Tooltip title={formatDate(activity.date_deadline)}>
            <Typography component="span" sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: colors.color }}>
              {deadlineText(activity.date_deadline)}:
            </Typography>
          </Tooltip>
          <Typography component="span" sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--text-primary)' }}>{activity.label}</Typography>
          <Typography component="span" sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>for {activity.user_name}</Typography>
          {activity.note && (
            <Button size="small" onClick={() => setShowNote((v) => !v)} sx={{ ...smallButton, height: 22, p: 0, minWidth: 0, color: 'var(--text-secondary)' }}>
              {showNote ? 'hide note' : 'note'}
            </Button>
          )}
        </Box>
        {showNote && activity.note && (
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-body)', whiteSpace: 'pre-wrap', mt: 0.25 }}>{activity.note}</Typography>
        )}
        {feedback === null ? (
          <Box sx={{ display: 'flex', gap: 0.5, mt: 0.25 }}>
            <Button size="small" startIcon={<CheckCircleOutline sx={{ fontSize: 'var(--font-base) !important' }} />} onClick={() => setFeedback('')}
              sx={{ ...smallButton, height: 26, color: 'var(--success-text)', px: 0.75 }}>Mark Done</Button>
            <Button size="small" startIcon={<EditOutlined sx={{ fontSize: 'var(--font-base) !important' }} />} onClick={() => onEdit(activity)}
              sx={{ ...smallButton, height: 26, color: 'var(--text-body)', px: 0.75 }}>Edit</Button>
            <Button size="small" startIcon={<CloseOutlined sx={{ fontSize: 'var(--font-base) !important' }} />} onClick={() => onCancel(activity)}
              sx={{ ...smallButton, height: 26, color: 'var(--text-muted)', px: 0.75 }}>Cancel</Button>
          </Box>
        ) : (
          <Box sx={{ mt: 0.75 }}>
            <TextField size="small" fullWidth multiline minRows={2} autoFocus placeholder="Write feedback (optional)"
              value={feedback} onChange={(e) => setFeedback(e.target.value)} disabled={busy}
              InputProps={{ sx: { fontSize: 'var(--font-base)' } }} />
            <Box sx={{ display: 'flex', gap: 0.75, mt: 0.75 }}>
              <Button size="small" variant="contained" disabled={busy} onClick={() => finish(false)}
                sx={{ ...smallButton, bgcolor: 'var(--color-primary)', '&:hover': { bgcolor: 'var(--color-primary-dark)' } }}>Done</Button>
              <Button size="small" variant="outlined" disabled={busy} onClick={() => finish(true)}
                sx={{ ...smallButton, color: 'var(--color-primary)', borderColor: 'var(--border-strong)' }}>Done &amp; Schedule Next</Button>
              <Button size="small" disabled={busy} onClick={() => setFeedback(null)} sx={{ ...smallButton, color: 'var(--text-secondary)' }}>Discard</Button>
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  );
}

// ---------------------------------------------------------------- the panel
/**
 * Props: model, recordId, refreshKey, onTimelineChanged (an activity was marked done: reload the timeline),
 *        onActivitiesChange(list), scheduleRequest ({ category, at }: a new object opens the Schedule dialog,
 *        e.g. from the chatter's Schedule Activity button or the form's Meeting button).
 */
export default function ActivityPanel({ model, recordId, refreshKey = null, onTimelineChanged, onActivitiesChange,
  scheduleRequest = null }) {
  const [activities, setActivities] = useState([]);
  const [error, setError] = useState(null);
  const [dialog, setDialog] = useState(null); // { activity } or { category }

  const load = useCallback(async () => {
    if (!model || !recordId) return;
    try {
      const list = await activityService.forRecord(model, recordId);
      setActivities(list);
      onActivitiesChange?.(list);
    } catch (err) {
      setError(err.message || 'Could not load the planned activities.');
    }
  }, [model, recordId, onActivitiesChange]);

  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => {
    if (scheduleRequest) setDialog({ category: scheduleRequest.category || null });
  }, [scheduleRequest]);

  const run = async (action) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message || 'The action could not be completed.');
    }
    await load();
  };

  const handleDone = (activity, feedback, scheduleNext) => run(async () => {
    await activityService.done(activity.id, feedback);
    onTimelineChanged?.();
    if (scheduleNext) setDialog({ category: null });
  });
  const handleCancel = (activity) => {
    if (window.confirm(`Cancel "${activity.label}"? It is removed without a trace in the history.`)) {
      run(() => activityService.cancel(activity.id));
    }
  };

  const overdue = useMemo(() => activities.filter((a) => deadlineState(a.date_deadline) === 'overdue').length, [activities]);

  return (
    <>
      {activities.length > 0 && (
        <Box sx={{ mt: 1.5, px: 1.25, py: 0.5, border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', bgcolor: 'var(--bg-app)' }}>
          <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--text-body)', pt: 0.75, textTransform: 'none', letterSpacing: 'normal' }}>
            Planned activities ({activities.length}){overdue > 0 && <Box component="span" sx={{ color: STATE_COLORS.overdue.color, ml: 0.75 }}>· {overdue} overdue</Box>}
          </Typography>
          {activities.map((activity) => (
            <ActivityRow key={activity.id} activity={activity} onDone={handleDone}
              onEdit={(item) => setDialog({ activity: item })} onCancel={handleCancel} />
          ))}
        </Box>
      )}
      {error && <Alert severity="error" sx={{ mt: 1, py: 0.75, fontSize: 'var(--font-sm)' }} onClose={() => setError(null)}>{error}</Alert>}
      <ActivityDialog open={Boolean(dialog)} onClose={() => setDialog(null)} model={model} recordId={recordId}
        activity={dialog?.activity || null} initialCategory={dialog?.category || null} onSaved={load} />
    </>
  );
}

