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
};

