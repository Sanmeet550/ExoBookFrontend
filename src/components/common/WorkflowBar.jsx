import { useEffect, useState } from 'react';
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { workflowService } from '../../services/resources/workflowService';
import { statusSteps, workflowButtons } from './workflowShared';
import { StatusSteps } from './ui';

/** The states and actions of a document model (GET /workflow/{model}); null while loading. */
export function useWorkflow(model) {
  const [flow, setFlow] = useState(null);
  useEffect(() => {
    let alive = true;
    workflowService.describe(model).then((f) => alive && setFlow(f)).catch(() => alive && setFlow(null));
    return () => { alive = false; };
  }, [model]);
  return flow;
}

/** Confirmation of an action ("Cancel this order?"), shared by the workflow bar and the screens. */
export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', onConfirm, onClose, busy }) {
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent><Typography sx={{ fontSize: 'var(--font-base)' }}>{message}</Typography></DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Back</Button>
        <Button variant="contained" onClick={onConfirm} disabled={busy}
          startIcon={busy ? <CircularProgress size={12} /> : null}>{confirmLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * WorkflowBar: the action buttons and the status steps of a document, built from the server's workflow
 * (services/workflow.py): no screen hard-codes states, labels or which action is allowed when.
 *
 * Props
 *   flow       the workflow (useWorkflow(model))
 *   state      the record's state
 *   onAction   async (name) => void   runs the action (the screen calls its API and refreshes the record)
 *   only       action names to show (default: every button action allowed in the state)
 *   children   extra buttons, shown before the workflow's
 */
export default function WorkflowBar({ flow, state, onAction, only = null, children }) {
  const [busy, setBusy] = useState(null);
  const [asking, setAsking] = useState(null);
  if (!flow) return null;
  const steps = statusSteps(flow, state);
  const actions = workflowButtons(flow, state, only);
  const run = async (action) => {
    setBusy(action.name);
    try {
      await onAction(action.name);
    } finally {
      setBusy(null);
      setAsking(null);
    }
  };
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      {children}
      {actions.map((action) => (
        <Button key={action.name} variant={action.primary ? 'contained' : 'outlined'}
          disabled={Boolean(busy)} startIcon={busy === action.name ? <CircularProgress size={12} /> : null}
          onClick={() => (action.confirm ? setAsking(action) : run(action))}>
          {action.label}
        </Button>
      ))}
      <StatusSteps steps={steps} current={state} />
      {asking && (
        <ConfirmDialog open title={asking.label} message={asking.confirm} confirmLabel={asking.label}
          busy={Boolean(busy)} onClose={() => setAsking(null)} onConfirm={() => run(asking)} />
      )}
    </Box>
  );
}
