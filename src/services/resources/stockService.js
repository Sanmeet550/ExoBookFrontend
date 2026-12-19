import apiClient from '../apiClient';
import { createResourceService } from '../apiService';

/**
 * Inventory operations (backend: api/stock.py, services/stock/). Quantities come back as exact decimal
 * strings; screens format them for display and send numbers or strings back.
 *
 * Actions that move stock (validate, return, apply an adjustment, scrap) send an Idempotency-Key, so a
 * double click or a retried request is done once.
 */
const idempotencyKey = () =>
  (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const once = () => ({ headers: { 'Idempotency-Key': idempotencyKey() } });

const queryOf = (params = {}) => {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
};

export const pickingService = {
  ...createResourceService({
    list: '/stock/picking/view/all',
    detail: (id) => `/stock/picking/view/${id}`,
    create: '/stock/picking/create',
    update: (id) => `/stock/picking/update/${id}`,
    delete: (id) => `/stock/picking/delete/${id}`,
  }),
  list: (params) => apiClient.get(`/stock/picking/view/all${queryOf(params)}`),
  confirm: (id) => apiClient.post(`/stock/picking/${id}/confirm`, {}),
  assign: (id) => apiClient.post(`/stock/picking/${id}/assign`, {}),
  unreserve: (id) => apiClient.post(`/stock/picking/${id}/unreserve`, {}),
  setQuantities: (id, moves) => apiClient.post(`/stock/picking/${id}/set-quantities`, { moves }),
  validate: (id, body = {}) => apiClient.post(`/stock/picking/${id}/validate`, body, once()),
  cancel: (id) => apiClient.post(`/stock/picking/${id}/cancel`, {}),
  returnable: (id) => apiClient.get(`/stock/picking/${id}/returnable`),
  createReturn: (id, body) => apiClient.post(`/stock/picking/${id}/return`, body, once()),
};

export const pickingTypeService = {
  list: (params) => apiClient.get(`/stock/picking-type/view/all${queryOf(params)}`),
  update: (id, payload) => apiClient.patch(`/stock/picking-type/update/${id}`, payload),
};

export const stockMoveService = {
  list: (params) => apiClient.get(`/stock/move/view/all${queryOf(params)}`),
};

export const quantService = {
  list: (params) => apiClient.get(`/stock/quant/view/all${queryOf(params)}`),
  availability: (productId, params) => apiClient.get(`/stock/product/${productId}/availability${queryOf(params)}`),
  integrity: (params) => apiClient.get(`/stock/integrity/quants${queryOf(params)}`),
};

export const lotService = createResourceService({
  list: '/stock/lot/view/all',
  create: '/stock/lot/create',
  update: (id) => `/stock/lot/update/${id}`,
});

export const stockReasonService = createResourceService({
  list: '/stock/reason/view/all',
  create: '/stock/reason/create',
  update: (id) => `/stock/reason/update/${id}`,
  delete: (id) => `/stock/reason/delete/${id}`,
});

export const adjustmentService = {
  ...createResourceService({
    list: '/stock/adjustment/view/all',
    detail: (id) => `/stock/adjustment/view/${id}`,
    create: '/stock/adjustment/create',
    delete: (id) => `/stock/adjustment/delete/${id}`,
  }),
  start: (id) => apiClient.post(`/stock/adjustment/${id}/start`, {}),
  setLines: (id, lines) => apiClient.put(`/stock/adjustment/${id}/lines`, { lines }),
  apply: (id) => apiClient.post(`/stock/adjustment/${id}/apply`, {}, once()),
  approve: (id) => apiClient.post(`/stock/adjustment/${id}/approve`, {}),
  cancel: (id) => apiClient.post(`/stock/adjustment/${id}/cancel`, {}),
};

export const scrapService = {
  ...createResourceService({
    list: '/stock/scrap/view/all',
    detail: (id) => `/stock/scrap/view/${id}`,
    delete: (id) => `/stock/scrap/delete/${id}`,
  }),
  create: (payload) => apiClient.post('/stock/scrap/create', payload, once()),
  validate: (id) => apiClient.post(`/stock/scrap/${id}/validate`, {}),
};

/** Reordering rules (backend api/stock.py, services/stock/orderpoint.py), read by the manufacturing planning. */
export const orderpointService = createResourceService({
  list: '/stock/orderpoint/view/all',
  detail: (id) => `/stock/orderpoint/view/${id}`,
  create: '/stock/orderpoint/create',
  update: (id) => `/stock/orderpoint/update/${id}`,
  delete: (id) => `/stock/orderpoint/delete/${id}`,
});
