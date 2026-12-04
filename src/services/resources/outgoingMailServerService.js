import { createResourceService } from '../apiService';
import { apiClient } from '../apiClient';

// Outgoing mail servers (backend: api/mail_server.py). The password is write-only: views only say has_password.
export const outgoingMailServerService = {
  ...createResourceService({
    list: '/outgoing_mail_server/view/all',
    detail: (id) => `/outgoing_mail_server/view/${id}`,
    create: '/outgoing_mail_server/create',
    update: (id) => `/outgoing_mail_server/update/${id}`,
    delete: (id) => `/outgoing_mail_server/delete/${id}`,
    updateMethod: 'PATCH',
  }),
  /** Test Connection with the saved settings: { ok, message } (ok=false is not an HTTP error). */
  testConnection: (id) => apiClient.post(`/outgoing_mail_server/test/${id}`),
  /** Send Test Email: { email_to, email_from? } -> { ok, message, email_id, status, smtp_code, smtp_response }. */
  sendTestEmail: (id, payload) => apiClient.post(`/outgoing_mail_server/send_test/${id}`, payload),
};
