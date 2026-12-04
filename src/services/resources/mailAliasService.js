import { createResourceService } from '../apiService';
import { apiClient } from '../apiClient';

// Email Aliases and Email Processing Logs (backend: api/mail_alias.py).
export const mailAliasService = {
  ...createResourceService({
    list: '/mail_alias/view/all',
    detail: (id) => `/mail_alias/view/${id}`,
    create: '/mail_alias/create',
    update: (id) => `/mail_alias/update/${id}`,
    delete: (id) => `/mail_alias/delete/${id}`,
    updateMethod: 'PATCH',
  }),
  /** What an alias can route to: [{ value, label, needs_company }]. */
  targets: () => apiClient.get('/mail_alias/targets'),
  /** Routing decisions, newest first. params: level, step, message_id, limit. */
  processingLogs: (params = {}) => apiClient.get('/mail_processing_log/view/all', { params }),
};
