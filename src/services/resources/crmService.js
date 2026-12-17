import apiClient from '../apiClient';
import { createResourceService } from '../apiService';

/**
 * CRM Lead / Opportunity Resource Service
 *
 * FastAPI Backend endpoints:
 *   GET    /crm/view/all
 *   GET    /crm/view/{lead_id}
 *   POST   /crm/create
 *   PATCH  /crm/update/{lead_id}
 *   DELETE /crm/delete/{lead_id}
 *   GET    /crm/merge_candidates/{lead_id}   opportunities a lead can be merged into
 *   POST   /crm/convert/{lead_id}            { action: 'convert' | 'merge', opportunity_id }
 *   POST   /crm/mark_won/{lead_id}           the team's first won stage
 *   POST   /crm/mark_lost/{lead_id}          { lost_reason_id, feedback }  (archived)
 *   POST   /crm/restore/{lead_id}            a lost record comes back
 *   GET    /crm/similar/{lead_id}            same email, phone, customer or company name
 */
export const crmService = {
  ...createResourceService({
    list: '/crm/view/all',
    detail: (id) => `/crm/view/${id}`,
    create: '/crm/create',
    update: (id) => `/crm/update/${id}`,
    delete: (id) => `/crm/delete/${id}`,
    updateMethod: 'PATCH',
  }),
  mergeCandidates: (leadId) => apiClient.get(`/crm/merge_candidates/${leadId}`),
  convert: (leadId, data) => apiClient.post(`/crm/convert/${leadId}`, data),
  markWon: (leadId) => apiClient.post(`/crm/mark_won/${leadId}`, {}),
  markLost: (leadId, data) => apiClient.post(`/crm/mark_lost/${leadId}`, data),
  restore: (leadId) => apiClient.post(`/crm/restore/${leadId}`, {}),
  similar: (leadId) => apiClient.get(`/crm/similar/${leadId}`),
};

// CRM > Settings > Lost Reasons
export const lostReasonService = createResourceService({
  list: '/crm_lost_reason/view/all?include_archived=true',
  detail: (id) => `/crm_lost_reason/view/${id}`,
  create: '/crm_lost_reason/create',
  update: (id) => `/crm_lost_reason/update/${id}`,
  delete: (id) => `/crm_lost_reason/delete/${id}`,
  updateMethod: 'PATCH',
});

