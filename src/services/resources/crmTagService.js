import { createResourceService } from '../apiService';

// CRM Tag API endpoints: GET /crm_tag/view/all, POST /crm_tag/create, PATCH /crm_tag/update/{id}, DELETE /crm_tag/delete/{id}
export const crmTagService = createResourceService({
  list: '/crm_tag/view/all',
  detail: (id) => `/crm_tag/view/${id}`,
  create: '/crm_tag/create',
  update: (id) => `/crm_tag/update/${id}`,
  delete: (id) => `/crm_tag/delete/${id}`,
  updateMethod: 'PATCH',
});
