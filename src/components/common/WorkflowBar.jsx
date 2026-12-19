import { useEffect, useState } from 'react';
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { workflowService } from '../../services/resources/workflowService';
import { statusSteps, workflowButtons } from './workflowShared';

const buttonSx = { height: 28, fontSize: '0.6875rem', textTransform: 'none' };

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
      <DialogTitle sx={{ fontSize: '0.9375rem', fontWeight: 600 }}>{title}</DialogTitle>
      <DialogContent><Typography sx={{ fontSize: '0.8125rem' }}>{message}</Typography></DialogContent>
      <DialogActions>
        <Button size="small" sx={buttonSx} onClick={onClose} disabled={busy}>Back</Button>
        <Button size="small" variant="contained" sx={buttonSx} onClick={onConfirm} disabled={busy}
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
        <Button key={action.name} size="small" sx={buttonSx} variant={action.primary ? 'contained' : 'outlined'}
          disabled={Boolean(busy)} startIcon={busy === action.name ? <CircularProgress size={12} /> : null}
          onClick={() => (action.confirm ? setAsking(action) : run(action))}>
          {action.label}
        </Button>
      ))}
      <Box sx={{ display: 'flex', alignItems: 'center', ml: 1 }} aria-label="Status">
        {steps.map((step, index) => {
          const current = step.value === state;
          return (
            <Box key={step.value} sx={{
              px: 1.25, py: 0.25, fontSize: '0.6875rem', fontWeight: current ? 700 : 500, whiteSpace: 'nowrap',
              color: current ? 'primary.contrastText' : 'text.secondary', bgcolor: current ? 'primary.main' : 'action.hover',
              borderRadius: index === 0 ? '12px 0 0 12px' : index === steps.length - 1 ? '0 12px 12px 0' : 0,
              borderRight: index < steps.length - 1 ? '1px solid' : 'none', borderColor: 'background.paper',
            }}>
              {step.label}
            </Box>
          );
        })}
      </Box>
      {asking && (
        <ConfirmDialog open title={asking.label} message={asking.confirm} confirmLabel={asking.label}
          busy={Boolean(busy)} onClose={() => setAsking(null)} onConfirm={() => run(asking)} />
      )}
    </Box>
  );
}
