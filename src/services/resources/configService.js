import apiClient from '../apiClient';

/**
 * Configuration settings (backend: api/config.py, services/config/). A setting has a value per scope
 * (global, company, warehouse, product category, product); the most specific one wins and an empty value
 * inherits. Financial settings need a reason. CONFIGURATION_GUIDE.md.
 */
const queryOf = (params = {}) => {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
};

export const configService = {
  effective: (params) => apiClient.get(`/config/effective${queryOf(params)}`),
  resolve: (key, params) => apiClient.get(`/config/resolve/${key}${queryOf(params)}`),
  impact: (params) => apiClient.get(`/config/impact${queryOf(params)}`),
  set: (body) => apiClient.put('/config/values', body),
  reset: (body) => apiClient.post('/config/values/reset', body),
};
