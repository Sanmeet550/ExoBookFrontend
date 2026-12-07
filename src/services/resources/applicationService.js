import apiClient from '../apiClient';

/**
 * Applications (Settings > Applications) — the backend application registry (APPLICATIONS.md).
 *
 *   GET  /applications                       every application (administrators); ?installed=&category=&search=
 *   GET  /applications/installed             installed applications the signed-in user may use
 *   GET  /applications/{id}/preview          dependencies to install / dependents / records kept
 *   POST /applications/{id}/install          installs it with its missing dependencies
 *   POST /applications/{id}/uninstall        ?with_dependents=true also uninstalls what depends on it
 *   POST /applications/{id}/upgrade
 *   GET  /applications/role-access           roles x applications
 *   PUT  /applications/{id}/roles            { group_ids } (empty: every internal user)
 *   GET  /applications/logs                  install / uninstall / upgrade / role activity
 */
export const applicationService = {
  list: () => apiClient.get('/applications'),
  installed: () => apiClient.get('/applications/installed'),
  preview: (id) => apiClient.get(`/applications/${id}/preview`),
  install: (id) => apiClient.post(`/applications/${id}/install`, {}),
  uninstall: (id, withDependents = false) =>
    apiClient.post(`/applications/${id}/uninstall${withDependents ? '?with_dependents=true' : ''}`, {}),
  upgrade: (id) => apiClient.post(`/applications/${id}/upgrade`, {}),
  roleAccess: () => apiClient.get('/applications/role-access'),
  setRoles: (id, groupIds) => apiClient.put(`/applications/${id}/roles`, { group_ids: groupIds }),
  logs: (params = {}) => apiClient.get('/applications/logs', { params }),
};
