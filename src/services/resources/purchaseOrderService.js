import apiClient from '../apiClient';

/**
 * Purchase Order Service (backend: api/purchase.py, models/purchase.py)
 *
 *   GET    /purchase/view/all            orders with their lines and amount_untaxed
 *   GET    /purchase/view/{id}
 *   POST   /purchase/create              { partner_id, ..., order_lines: [...] }   number P00001 when none
 *   PATCH  /purchase/update/{id}         order_lines = the full list (lines left out are deleted)
 *   DELETE /purchase/delete/{id}
 * Subtotals and the total are computed by the server.
 */
export const purchaseOrderService = {
  getAll: () => apiClient.get('/purchase/view/all'),
  getById: (id) => apiClient.get(`/purchase/view/${id}`),
  create: (data) => apiClient.post('/purchase/create', data),
  update: (id, data) => apiClient.patch(`/purchase/update/${id}`, data),
  delete: (id) => apiClient.delete(`/purchase/delete/${id}`),
  /** Workflow: draft (Request for Quotation) -> purchase (Purchase Order) -> cancel. */
  setState: (id, state) => apiClient.patch(`/purchase/update/${id}`, { state }),
  /** A draft vendor bill of what is left to bill, or of { lines: [{ line_id, quantity }] }. */
  createBill: (id, body = {}) => apiClient.post(`/purchase/${id}/create-bill`, body),
};
