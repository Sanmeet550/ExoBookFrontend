import apiClient from './apiClient';

/**
 * Authentication Service
 *
 * FastAPI Backend endpoints:
 *   POST /auth/login   { login, password } -> { access_token, token_type, user }
 *   GET  /auth/me      -> current user
 *   GET  /auth/access  -> { full_access, models: { table: { read, create, write, delete, export, ... } } }
 *   GET  /auth/menus   -> { applications: [technical names], menus: [{ key, name, icon, group, children }] }
 */
export const authService = {
  login: (login, password) => apiClient.post('/auth/login', { login, password }),
  me: () => apiClient.get('/auth/me'),
  access: () => apiClient.get('/auth/access'),
  menus: () => apiClient.get('/auth/menus'),
};
