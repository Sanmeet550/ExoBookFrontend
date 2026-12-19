import apiClient from '../apiClient';
/** States and actions of a document (GET /workflow/{model}), loaded once per model. */
const workflows = {};
export const workflowService = {
  describe: (model) => {
    if (!workflows[model]) workflows[model] = apiClient.get(`/workflow/${model}`).catch((err) => { delete workflows[model]; throw err; });
    return workflows[model];
  },
};
