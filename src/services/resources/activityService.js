import apiClient from '../apiClient';
import { createResourceService } from '../apiService';
import { todayInUserZone } from '../../utils/dateTime';

/**
 * Scheduled activities (backend: api/mail_activity.py, ACTIVITIES.md).
 *
 *   GET    /activity_type/view/all                    types (Call, Meeting, Email, To-Do ...)
 *   GET    /activities/{model}/{id}?today=            a record's planned activities, soonest first
 *   POST   /activities/{model}/{id}?today=            schedule { activity_type_id, summary, note, date_deadline, user_id }
 *   PATCH  /activities/{activityId}?today=            edit
 *   POST   /activities/{activityId}/done              { feedback } -> written to the record's timeline
 *   DELETE /activities/{activityId}                   cancel
 *   GET    /activities/my?model_name=&state=&today=   { activities, counts: { overdue, today, planned } }
 *
 * `today` is the user's day, so "overdue" / "today" follow their time zone.
 */
export const activityTypeService = createResourceService({
  list: '/activity_type/view/all?include_archived=true',
  detail: (id) => `/activity_type/view/${id}`,
  create: '/activity_type/create',
  update: (id) => `/activity_type/update/${id}`,
  delete: (id) => `/activity_type/delete/${id}`,
  updateMethod: 'PATCH',
});

const today = () => `today=${todayInUserZone()}`;

export const activityService = {
  types: () => apiClient.get('/activity_type/view/all'),
  forRecord: (model, recordId) => apiClient.get(`/activities/${model}/${recordId}?${today()}`),
  schedule: (model, recordId, data) => apiClient.post(`/activities/${model}/${recordId}?${today()}`, data),
  update: (activityId, data) => apiClient.patch(`/activities/${activityId}?${today()}`, data),
  done: (activityId, feedback) => apiClient.post(`/activities/${activityId}/done`, { feedback: feedback || null }),
  cancel: (activityId) => apiClient.delete(`/activities/${activityId}`),
  my: ({ model, state } = {}) => {
    const params = [today()];
    if (model) params.push(`model_name=${encodeURIComponent(model)}`);
    if (state) params.push(`state=${state}`);
    return apiClient.get(`/activities/my?${params.join('&')}`);
  },
};

/** Whole days from today to a due date ("YYYY-MM-DD"): negative when overdue. */
export const daysUntil = (deadline) => {
  if (!deadline) return null;
  const day = (text) => Date.UTC(...String(text).slice(0, 10).split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
  return Math.round((day(deadline) - day(todayInUserZone())) / 86400000);
};

/** 'overdue' | 'today' | 'planned' for a due date, in the user's time zone. */
export const deadlineState = (deadline) => {
  const days = daysUntil(deadline);
  if (days === null) return null;
  if (days < 0) return 'overdue';
  return days === 0 ? 'today' : 'planned';
};

/** "Yesterday", "3 days overdue", "Today", "Tomorrow", "Due in 5 days". */
export const deadlineText = (deadline) => {
  const days = daysUntil(deadline);
  if (days === null) return '';
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${-days} days overdue`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `Due in ${days} days`;
};

export const STATE_COLORS = {
  overdue: { color: 'var(--danger-text)', bg: 'var(--danger-soft)', border: 'var(--danger-border)' },
  today: { color: 'var(--warning-text)', bg: 'var(--warning-soft)', border: 'var(--warning-border)' },
  planned: { color: 'var(--success-text)', bg: 'var(--success-soft)', border: 'var(--success-border)' },
};
