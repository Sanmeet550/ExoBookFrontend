import apiClient from '../apiClient';

/**
 * Inventory valuation (backend: api/valuation.py, services/valuation/). Amounts and quantities come back as
 * exact decimal strings. INVENTORY_VALUATION_LOGIC.md.
 */
const queryOf = (params = {}) => {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== false);
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
};

export const valuationService = {
  summary: (params) => apiClient.get(`/valuation/summary${queryOf(params)}`),
  layers: (params) => apiClient.get(`/valuation/layer/view/all${queryOf(params)}`),
  negativeStock: () => apiClient.get('/valuation/negative-stock'),
  integrity: () => apiClient.get('/valuation/integrity'),
  productCost: (productId) => apiClient.get(`/valuation/product/${productId}/cost`),
  setStandardPrice: (productId, body) => apiClient.post(`/valuation/product/${productId}/standard-price`, body),
  revalue: (productId, body) => apiClient.post(`/valuation/product/${productId}/revalue`, body),
  costingChange: (body) => apiClient.post('/valuation/costing-change', body),
  opening: (body = {}) => apiClient.post('/valuation/opening', body),
  priceDifference: (moveId, body) => apiClient.post(`/valuation/move/${moveId}/price-difference`, body),
};

/** Landed costs (LANDED_COSTS.md): Draft -> Compute -> Computed -> Validate -> Validated ('posted'). */
export const landedCostService = {
  getAll: (params) => apiClient.get(`/valuation/landed-cost/view/all${queryOf(params)}`),
  getById: (id) => apiClient.get(`/valuation/landed-cost/view/${id}`),
  create: (payload) => apiClient.post('/valuation/landed-cost/create', payload),
  update: (id, payload) => apiClient.patch(`/valuation/landed-cost/update/${id}`, payload),
  compute: (id) => apiClient.post(`/valuation/landed-cost/${id}/compute`, {}),
  validate: (id) => apiClient.post(`/valuation/landed-cost/${id}/validate`, {}),
  post: (id) => apiClient.post(`/valuation/landed-cost/${id}/post`, {}),
  cancel: (id) => apiClient.post(`/valuation/landed-cost/${id}/cancel`, {}),
  resetToDraft: (id) => apiClient.post(`/valuation/landed-cost/${id}/reset-to-draft`, {}),
  reverse: (id, reason) => apiClient.post(`/valuation/landed-cost/${id}/reverse`, { reason: reason || null }),
  delete: (id) => apiClient.delete(`/valuation/landed-cost/delete/${id}`),
  adjustments: (id) => apiClient.get(`/valuation/landed-cost/${id}/adjustments`),
  entries: (id) => apiClient.get(`/valuation/landed-cost/${id}/accounting-entries`),
  eligibleReceipts: (params) => apiClient.get(`/valuation/landed-cost/eligible-receipts${queryOf(params)}`),
  eligibleProducts: (params) => apiClient.get(`/valuation/landed-cost/eligible-products${queryOf(params)}`),
  analysis: (params) => apiClient.get(`/valuation/landed-cost/analysis${queryOf(params)}`),
  productCosts: (params) => apiClient.get(`/valuation/landed-cost/product-costs${queryOf(params)}`),
  ofBill: (billId) => apiClient.get(`/accounting/invoice/${billId}/landed-costs`),
  createFromBill: (billId, body = {}) => apiClient.post(`/accounting/invoice/${billId}/create-landed-cost`, body),
};

export const periodService = {
  getAll: () => apiClient.get('/valuation/period/view/all'),
  create: (payload) => apiClient.post('/valuation/period/create', payload),
  close: (id) => apiClient.post(`/valuation/period/${id}/close`, {}),
  reopen: (id, reason) => apiClient.post(`/valuation/period/${id}/reopen`, { reason }),
  delete: (id) => apiClient.delete(`/valuation/period/delete/${id}`),
  snapshots: (id) => apiClient.get(`/valuation/period/${id}/snapshots`),
};
