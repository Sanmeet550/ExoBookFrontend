/**
 * Document workflows on the screens: the states and actions come from the server (GET /workflow/{model},
 * backend services/workflow.py); these pure helpers decide what the status bar shows. WorkflowBar.jsx renders them.
 */
/** The status bar: the states in order, without the folded ones (Cancelled) unless the record is in one. */
export function statusSteps(flow, state) {
  if (!flow) return [];
  return flow.states.filter((s) => !s.folded || s.value === state);
}

/** The buttons of the status bar for a record in `state` (actions marked button, allowed in that state). */
export function workflowButtons(flow, state, only = null) {
  if (!flow) return [];
  return flow.actions.filter((a) => a.button && a.from_states.includes(state) && (!only || only.includes(a.name)));
}

export const stateLabel = (flow, state) => flow?.states.find((s) => s.value === state)?.label || state || '';
