import {
  Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid, Typography,
} from '@mui/material';
import {
  CheckCircleOutline, ErrorOutline, RemoveCircleOutline, HourglassTopOutlined,
} from '@mui/icons-material';
import { formatDateTime } from '../../../utils/dateTime';

// Shared by Scheduled Actions and Execution Logs (backend: api/scheduled_action.py).

export const STATUS = {
  success: { label: 'Success', color: 'success', Icon: CheckCircleOutline },
  failed: { label: 'Failed', color: 'error', Icon: ErrorOutline },
  running: { label: 'Running', color: 'info', Icon: HourglassTopOutlined },
  skipped: { label: 'Skipped', color: 'default', Icon: RemoveCircleOutline },
};

export const TRIGGERS = { scheduled: 'Scheduled', retry: 'Retry', manual: 'Run Manually' };

/** A status as a coloured chip; "running" spins. */
export function StatusChip({ status, empty = 'Never run' }) {
  if (!status) return <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)' }}>{empty}</Typography>;
  const info = STATUS[status] || { label: status, color: 'default' };
  const icon = status === 'running'
    ? <CircularProgress size={10} sx={{ color: 'inherit', ml: '6px !important' }} />
    : info.Icon ? <info.Icon sx={{ fontSize: '13px !important' }} /> : undefined;
  return (
    <Chip size="small" color={info.color} icon={icon} label={info.label}
      variant={status === 'skipped' ? 'outlined' : 'filled'}
      sx={{ fontWeight: 600, fontSize: 'var(--font-xs)', height: 24 }} />
  );
}

/** 0.42 -> "0.4 s", 75 -> "1 min 15 s". */
export const formatDuration = (seconds) => {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes} min${rest ? ` ${rest} s` : ''}`;
};

/** Seconds (100) -> "1 min 40 s"; for timeouts and delays. */
export const formatSeconds = (seconds) => (seconds ? formatDuration(Number(seconds)) : '—');

function Info({ label, children }) {
  return (
    <Grid item xs={6} sm={4}>
      <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 'normal' }}>{label}</Typography>
      <Box sx={{ fontSize: 'var(--font-base)', color: 'var(--text-primary)', mt: 0.25 }}>{children}</Box>
    </Grid>
  );
}

const preSx = {
  m: 0, p: 2, bgcolor: 'var(--bg-app)', border: '1px solid var(--border-color)', borderRadius: 1, fontSize: 'var(--font-sm)',
  fontFamily: 'Consolas, Menlo, monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 320, overflow: 'auto',
};

/** One execution: when, how long, result, error and details (the traceback for a crash). */
export function ExecutionDialog({ log, open, onClose, onOpenAction }) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-md)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
        Execution #{log?.id}{log?.action_name ? ` · ${log.action_name}` : ''}
        {log && <StatusChip status={log.status} />}
      </DialogTitle>
      <DialogContent dividers>
        {log && (
          <>
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Info label="Started">{formatDateTime(log.execution_start, '—')}</Info>
              <Info label="Ended">{formatDateTime(log.execution_end, log.status === 'running' ? 'Still running' : '—')}</Info>
              <Info label="Duration">{formatDuration(log.duration)}</Info>
              <Info label="Trigger">{TRIGGERS[log.trigger] || log.trigger}{log.triggered_by ? ` by ${log.triggered_by}` : ''}</Info>
              <Info label="Records Processed">{log.records_processed}</Info>
              <Info label="Retry Number">{log.retry_number ? `Retry ${log.retry_number}` : 'Regular run'}</Info>
              <Info label="Technical Identifier"><code>{log.action_code}</code></Info>
              <Info label="Process">{log.worker || '—'}</Info>
            </Grid>
            {log.error_message && (
              <Box sx={{ mb: 2 }}>
                <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: 'var(--danger-text)', mb: 0.5 }}>Error</Typography>
                <Box component="pre" sx={{ ...preSx, bgcolor: 'var(--danger-soft)', borderColor: 'var(--danger-border)', color: 'var(--danger-text)' }}>{log.error_message}</Box>
              </Box>
            )}
            <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: 'var(--text-primary)', mb: 0.5 }}>Details</Typography>
            <Box component="pre" sx={preSx}>{log.execution_details || 'The job reported no details.'}</Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        {onOpenAction && log && (
          <Button onClick={() => onOpenAction(log.scheduled_action_id)} sx={{ textTransform: 'none', mr: 'auto' }}>
            Open Scheduled Action
          </Button>
        )}
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
