import apiClient from '../apiClient';
import { createResourceService } from '../apiService';

/** Manufacturing masters (backend api/mrp.py, MANUFACTURING.md). */
const crud = (base) => createResourceService({
  list: `${base}/view/all`,
  detail: (id) => `${base}/view/${id}`,
  create: `${base}/create`,
  update: (id) => `${base}/update/${id}`,
  delete: (id) => `${base}/delete/${id}`,
});

export const workcenterService = crud('/mrp/workcenter');
export const routingService = crud('/mrp/routing');
export const operationService = crud('/mrp/operation');
export const calendarService = crud('/resource/calendar');

export const bomService = {
  ...crud('/mrp/bom'),
  find: (productId) => apiClient.get('/mrp/bom/find', { params: { product_id: productId } }),
  explode: (id, params = {}) => apiClient.get(`/mrp/bom/${id}/explode`, { params }),
  structure: (id, params = {}) => apiClient.get(`/mrp/bom/${id}/structure`, { params }),
  newRevision: (id, note) => apiClient.post(`/mrp/bom/${id}/new-revision`, { note: note || null }),
  revisions: (id) => apiClient.get(`/mrp/bom/${id}/revisions`),
};

/** Manufacturing orders and their actions (confirm / plan / cancel). */
export const productionService = {
  ...crud('/mrp/production'),
  confirm: (id) => apiClient.post(`/mrp/production/${id}/confirm`),
  plan: (id) => apiClient.post(`/mrp/production/${id}/plan`),
  cancel: (id) => apiClient.post(`/mrp/production/${id}/cancel`),
  // keyed by the workflow action names (GET /workflow/mrp_production)
  check_availability: (id) => apiClient.post(`/mrp/production/${id}/check-availability`),
  unreserve: (id) => apiClient.post(`/mrp/production/${id}/unreserve`),
  produce: (id, data = {}) => apiClient.post(`/mrp/production/${id}/produce`, data),
  /** Components, product and by-product moves with reservations and lots; Pick Components / Store transfers. */
  moves: (id) => apiClient.get(`/mrp/production/${id}/moves`),
  /** Cost Analysis: expected against actual cost, cost lines, journal entries (phase 6). */
  cost: (id) => apiClient.get(`/mrp/production/${id}/cost`),
  /** Scrap a component (open order) or the product / a by-product (done order); the order's scrap orders (phase 7). */
  scrap: (id, payload) => apiClient.post(`/mrp/production/${id}/scrap`, payload),
  scraps: (id) => apiClient.get(`/mrp/production/${id}/scraps`),
};

/** Unbuild orders (phase 7): take a made product apart; validate is idempotent. */
export const unbuildService = {
  ...crud('/mrp/unbuild'),
  validate: (id) => apiClient.post(`/mrp/unbuild/${id}/validate`),
  /** Draft: what it will consume and give back; done: values, variance, moves, entries. */
  analysis: (id) => apiClient.get(`/mrp/unbuild/${id}/analysis`),
};

/** Work orders and their timer. */
export const workorderService = {
  list: (params = {}) => apiClient.get('/mrp/workorder/view/all', { params }),
  getById: (id) => apiClient.get(`/mrp/workorder/view/${id}`),
  update: (id, data) => apiClient.patch(`/mrp/workorder/update/${id}`, data),
  time: (id) => apiClient.get(`/mrp/workorder/${id}/time`),
  start: (id) => apiClient.post(`/mrp/workorder/${id}/start`),
  pause: (id) => apiClient.post(`/mrp/workorder/${id}/pause`),
  block: (id, lossId, description) => apiClient.post(`/mrp/workorder/${id}/block`, { loss_id: lossId, description: description || null }),
  unblock: (id) => apiClient.post(`/mrp/workorder/${id}/unblock`),
  finish: (id, qtyProduced) => apiClient.post(`/mrp/workorder/${id}/finish`, qtyProduced == null || qtyProduced === '' ? {} : { qty_produced: String(qtyProduced) }),
  record: (id, minutes, description) => apiClient.post(`/mrp/workorder/${id}/record`, { minutes: String(minutes), description: description || null }),
};

export const lossService = crud('/mrp/loss');

/** Planning (phase 5): MRP runs and applying suggestions (drafts only), the MPS, capacity. */
export const planningService = {
  run: (warehouseId = null) => apiClient.post('/mrp/planning/run', { warehouse_id: warehouseId || null }),
  latest: () => apiClient.get('/mrp/planning/latest'),
  apply: (runId, lines) => apiClient.post('/mrp/planning/apply', { run_id: runId, lines }),
};

export const scheduleService = {
  ...crud('/mrp/schedule'),
  grid: (warehouseId = null) => apiClient.get('/mrp/schedule/grid', { params: warehouseId ? { warehouse_id: warehouseId } : {} }),
  setForecast: (id, data) => apiClient.post(`/mrp/schedule/${id}/forecast`, data),
  order: (id, date, vendorId = null) => apiClient.post(`/mrp/schedule/${id}/order`, { date, vendor_id: vendorId || null }),
};

export const capacityService = {
  load: (params) => apiClient.get('/mrp/capacity', { params }),
};

/** Costing (phase 6): done orders with their cost and where it went, Work in Progress balance. */
export const costingService = {
  reconciliation: (params = {}) => apiClient.get('/mrp/costing/reconciliation', { params }),
};

/** Manufacturing > Manufacturing Reports (backend services/mrp/reports.py): the ten reports and their CSV export. */
export const reportService = {
  list: () => apiClient.get('/mrp/report'),
  run: (name, params = {}) => apiClient.get(`/mrp/report/${name}`, { params }),
  /** query: the URL query of the filters (reportQuery) */
  exportCsv: (name, query) => apiClient.download(`/mrp/report/${name}?${query}${query ? '&' : ''}format=csv`, `${name}.csv`),
};
