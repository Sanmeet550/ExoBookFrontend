import { createResourceService } from '../apiService';
import { apiClient } from '../apiClient';

// Scheduled Actions (backend: api/scheduled_action.py, SCHEDULER.md). Administrators only.
export const scheduledActionService = {
  ...createResourceService({
    list: '/scheduled_action/view/all',
    detail: (id) => `/scheduled_action/view/${id}`,
    create: '/scheduled_action/create',
    update: (id) => `/scheduled_action/update/${id}`,
    delete: (id) => `/scheduled_action/delete/${id}`,
    updateMethod: 'PATCH',
  }),
  /** The registered jobs an action can run: [{ key, name, description, model_name }]. */
  jobs: () => apiClient.get('/scheduled_action/jobs'),
  /** { overdue, running, failed_last_24h, warnings: [text] }. */
  status: () => apiClient.get('/scheduled_action/status'),
  /** { schedule_type, interval_number, interval_type, cron_expression, timezone, next_execution_at }
   *  -> { valid, description, error, next_runs: [iso] }. Never saves. */
  preview: (schedule) => apiClient.post('/scheduled_action/preview', schedule),
  /** Run Manually -> { finished, message, log, action }. */
  run: (id) => apiClient.post(`/scheduled_action/run/${id}`),
  activate: (id) => apiClient.post(`/scheduled_action/activate/${id}`),
  deactivate: (id) => apiClient.post(`/scheduled_action/deactivate/${id}`),
  /** One action's executions, newest first -> { rows, total }. */
  logs: async (id, params = {}) => {
    const { data, headers } = await apiClient.getWithHeaders(`/scheduled_action/logs/${id}`, params);
    return { rows: Array.isArray(data) ? data : [], total: Number(headers.get('X-Total-Count')) || 0 };
  },
  /** Every execution. params: action_id, status, trigger, date_from, date_to, search, limit, offset. */
  allLogs: async (params = {}) => {
    const { data, headers } = await apiClient.getWithHeaders('/scheduled_action_log/view/all', params);
    return { rows: Array.isArray(data) ? data : [], total: Number(headers.get('X-Total-Count')) || 0 };
  },
  log: (id) => apiClient.get(`/scheduled_action_log/view/${id}`),
};
