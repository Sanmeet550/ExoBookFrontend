import apiClient from '../apiClient';

/**
 * Accounting (backend: api/account.py, services/account/). Amounts come back as exact decimal strings.
 * ACCOUNTING.md.
 */
const queryOf = (params = {}) => {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
};

export const accountService = {
  getAll: (params) => apiClient.get(`/accounting/account/view/all${queryOf(params)}`),
  create: (payload) => apiClient.post('/accounting/account/create', payload),
  update: (id, payload) => apiClient.patch(`/accounting/account/update/${id}`, payload),
  delete: (id) => apiClient.delete(`/accounting/account/delete/${id}`),
};

export const journalService = {
  getAll: () => apiClient.get('/accounting/journal/view/all'),
  create: (payload) => apiClient.post('/accounting/journal/create', payload),
  update: (id, payload) => apiClient.patch(`/accounting/journal/update/${id}`, payload),
};

export const entryService = {
  getAll: (params) => apiClient.get(`/accounting/move/view/all${queryOf(params)}`),
  getById: (id) => apiClient.get(`/accounting/move/view/${id}`),
  create: (payload) => apiClient.post('/accounting/move/create', payload),
  update: (id, payload) => apiClient.patch(`/accounting/move/update/${id}`, payload),
  post: (id) => apiClient.post(`/accounting/move/${id}/post`, {}),
  reverse: (id, body) => apiClient.post(`/accounting/move/${id}/reverse`, body),
  cancel: (id) => apiClient.post(`/accounting/move/${id}/cancel`, {}),
  delete: (id) => apiClient.delete(`/accounting/move/delete/${id}`),
};

export const accountingReportService = {
  ledger: (params) => apiClient.get(`/accounting/ledger${queryOf(params)}`),
  trialBalance: (params) => apiClient.get(`/accounting/trial-balance${queryOf(params)}`),
  stockCheck: (params) => apiClient.get(`/accounting/stock-check${queryOf(params)}`),
  postMissing: () => apiClient.post('/accounting/stock/post-missing', {}),
};

export const stockMappingService = {
  getAll: () => apiClient.get('/accounting/stock-mapping/view/all'),
  create: (payload) => apiClient.post('/accounting/stock-mapping/create', payload),
};

// ---------------------------------------------------------------- taxes (backend: api/account_tax.py)
const crud = (path) => ({
  getAll: () => apiClient.get(`/accounting/${path}/view/all`),
  getById: (id) => apiClient.get(`/accounting/${path}/view/${id}`),
  create: (payload) => apiClient.post(`/accounting/${path}/create`, payload),
  update: (id, payload) => apiClient.patch(`/accounting/${path}/update/${id}`, payload),
  delete: (id) => apiClient.delete(`/accounting/${path}/delete/${id}`),
});
export const taxService = {
  ...crud('tax'),
  /** Taxes and totals of a document on screen, computed by the server; nothing is saved. */
  preview: (document) => apiClient.post('/taxes/preview', document),
};
export const taxGroupService = crud('tax-group');
export const fiscalPositionService = crud('fiscal-position');
export const paymentTermService = crud('payment-term');

/** Country tax packages (India GST, UAE VAT...): what exists, and installing one for the active company. */
export const localizationService = {
  getAll: () => apiClient.get('/accounting/localization'),
  install: (body) => apiClient.post('/accounting/localization/install', body),
};

// ---------------------------------------------------------------- invoices, bills, credit notes (api/invoice.py)
export const invoiceService = {
  getById: (id) => apiClient.get(`/accounting/invoice/view/${id}`),
  create: (payload) => apiClient.post('/accounting/invoice/create', payload),
  update: (id, payload) => apiClient.patch(`/accounting/invoice/update/${id}`, payload),
  post: (id) => apiClient.post(`/accounting/invoice/${id}/post`, {}),
  cancel: (id) => apiClient.post(`/accounting/invoice/${id}/cancel`, {}),
  creditNote: (id, body) => apiClient.post(`/accounting/invoice/${id}/credit-note`, body),
  delete: (id) => apiClient.delete(`/accounting/invoice/delete/${id}`),
};
