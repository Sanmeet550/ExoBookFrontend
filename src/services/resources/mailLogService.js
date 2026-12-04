import { apiClient } from '../apiClient';

// Email Logs (backend: api/mail_log.py). Read-only list / detail, plus Retry / Resend / Cancel.
export const mailLogService = {
  /** Newest first. params: direction, status, search, date_from, date_to, limit, offset. -> { rows, total } */
  list: async (params = {}) => {
    const { data, headers } = await apiClient.getWithHeaders('/mail_log/view/all', params);
    return { rows: Array.isArray(data) ? data : [], total: Number(headers.get('X-Total-Count')) || 0 };
  },
  getById: (id) => apiClient.get(`/mail_log/view/${id}`),
  /** Health: { queued, worker_last_seen_minutes, failed_24h, ..., warnings: [text] }. */
  status: () => apiClient.get('/mail_log/status'),
  headers: (id) => apiClient.get(`/mail_log/headers/${id}`),
  retry: (id) => apiClient.post(`/mail_log/retry/${id}`),
  /** Queued / failed / bounced email: delivered right away by the backend (not via the mail worker). */
  sendNow: (id) => apiClient.post(`/mail_log/send_now/${id}`),
  /** Without confirmDuplicate the backend answers 409 with the duplicate-send warning. */
  resend: (id, confirmDuplicate) => apiClient.post(`/mail_log/resend/${id}`, { confirm_duplicate: Boolean(confirmDuplicate) }),
  cancel: (id) => apiClient.post(`/mail_log/cancel/${id}`),
  /** New email (linked to no record): { senders, servers, configured, ... } like a chatter's email_defaults. */
  composeDefaults: () => apiClient.get('/mail_log/compose_defaults'),
  /** New email: sent right away; returns the email (status sent / failed / queued) like getById. */
  send: (payload) => apiClient.post('/mail_log/send', payload),
  downloadAttachment: (attachment) => apiClient.download(`/mail_log/attachment/${attachment.id}`, attachment.name),
  downloadRaw: (id) => apiClient.download(`/mail_log/raw/${id}`, `email-${id}.eml`),
};
