import apiClient from '../apiClient';
import { createResourceService } from '../apiService';

/** Quality (backend api/quality.py, QUALITY.md): control points and the checks they create. */
export const qualityPointService = createResourceService({
  list: '/quality/point/view/all',
  detail: (id) => `/quality/point/view/${id}`,
  create: '/quality/point/create',
  update: (id) => `/quality/point/update/${id}`,
  delete: (id) => `/quality/point/delete/${id}`,
});

export const qualityCheckService = {
  /** params: state (comma separated: none,pass,fail,cancel), picking_id, production_id, workorder_id, product_id, search */
  list: (params = {}) => apiClient.get('/quality/check/view/all', { params }),
  getById: (id) => apiClient.get(`/quality/check/view/${id}`),
  /** body: result (pass / fail), measure, qty_failed, lot_id, note */
  do: (id, body) => apiClient.post(`/quality/check/${id}/do`, body),
  retest: (id) => apiClient.post(`/quality/check/${id}/retest`),
  note: (id, note) => apiClient.patch(`/quality/check/update/${id}`, { note: note || null }),
};
