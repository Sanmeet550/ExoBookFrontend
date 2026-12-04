import { createResourceService } from '../apiService';
import { apiClient } from '../apiClient';

// Incoming mail servers (backend: api/mail_server.py). The password is write-only: views only say has_password.
export const incomingMailServerService = {
  ...createResourceService({
    list: '/incoming_mail_server/view/all',
    detail: (id) => `/incoming_mail_server/view/${id}`,
    create: '/incoming_mail_server/create',
    update: (id) => `/incoming_mail_server/update/${id}`,
    delete: (id) => `/incoming_mail_server/delete/${id}`,
    updateMethod: 'PATCH',
  }),
  /** Test Connection with the saved settings: { ok, message } (ok=false is not an HTTP error). */
  testConnection: (id) => apiClient.post(`/incoming_mail_server/test/${id}`),
  /** Fetch Now: the fetch run (status, counts, error). */
  fetchNow: (id) => apiClient.post(`/incoming_mail_server/fetch/${id}`),
  /** Last fetch runs, newest first. */
  history: (id) => apiClient.get(`/incoming_mail_server/history/${id}`),
};
