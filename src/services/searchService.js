import apiClient from './apiClient';

/**
 * Search Service
 *
 * Supplies the Odoo-style search bar with:
 * - the fields of a model, from the model registry (GET /ir_model_field/view/all?model_name=)
 * - display names of related records, to search relational fields by name
 *   (GET /ir_model/names/{model}?ids=1,2,3)
 * Both are cached for the browser session.
 */
const fieldCache = new Map(); // model -> Promise<fields[]>
const nameCache = new Map(); // model -> Map<id, name>
const pendingNames = new Map(); // model -> Map<id, request in flight>

export const searchService = {
  fields(model) {
    if (!fieldCache.has(model)) {
      const request = apiClient.get('/ir_model_field/view/all', { params: { model_name: model } }).catch((err) => {
        fieldCache.delete(model); // retry next time (e.g. registry not migrated yet)
        throw err;
      });
      fieldCache.set(model, request);
    }
    return fieldCache.get(model);
  },

  /** Type-ahead: up to `limit` records of a model whose name contains `name` -> [{ id, display_name }]. */
  nameSearch(model, name = '', limit = 8, domain = []) {
    return apiClient.post(`/records/${model}/name_search`, { name, limit, domain });
  },

  /** Returns Map<id, name> for the given ids, fetching only the ones not cached (or being fetched) yet. */
  async names(model, ids) {
    if (!nameCache.has(model)) nameCache.set(model, new Map());
    if (!pendingNames.has(model)) pendingNames.set(model, new Map());
    const cache = nameCache.get(model);
    const pending = pendingNames.get(model);
    const wanted = [...new Set(ids)].filter((id) => id !== null && id !== undefined && !cache.has(id));
    const missing = wanted.filter((id) => !pending.has(id));
    const waits = [...new Set(wanted.filter((id) => pending.has(id)).map((id) => pending.get(id)))];
    for (let i = 0; i < missing.length; i += 500) {
      const chunk = missing.slice(i, i + 500);
      const request = apiClient.get(`/ir_model/names/${model}`, { params: { ids: chunk.join(',') } })
        .then((rows) => {
          chunk.forEach((id) => cache.set(id, null)); // not visible / deleted: don't ask again
          rows.forEach((row) => cache.set(row.id, row.name));
        })
        .finally(() => chunk.forEach((id) => pending.delete(id)));
      chunk.forEach((id) => pending.set(id, request)); // two fields asking at once share one request
      waits.push(request);
    }
    await Promise.all(waits);
    return cache;
  },

  clear() {
    fieldCache.clear();
    nameCache.clear();
    pendingNames.clear();
  },
};
