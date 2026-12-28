import { Box, CircularProgress, Typography } from '@mui/material';
import { InboxOutlined } from '@mui/icons-material';

/** EmptyState: nothing to show, and what to do about it. */
export function EmptyState({ icon: Icon = InboxOutlined, title = 'No records found.', hint = null }) {
  return (
    <Box sx={{ py: 7, px: 3, textAlign: 'center' }}>
      <Box sx={{ width: 52, height: 52, mx: 'auto', mb: 1.75, borderRadius: 'var(--radius-lg)', bgcolor: 'var(--color-primary-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon sx={{ fontSize: 26, color: 'var(--color-primary)' }} />
      </Box>
      <Typography sx={{ fontSize: 'var(--font-lg)', fontWeight: 600, color: 'var(--text-primary)' }}>{title}</Typography>
      {hint && <Typography sx={{ mt: 0.5, fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>{hint}</Typography>}
    </Box>
  );
}

/** LoadingState: a spinner and what is being loaded. */
export function LoadingState({ label = 'Loading data...' }) {
  return (
    <Box role="status" sx={{ py: 7, textAlign: 'center' }}>
      <CircularProgress size={28} thickness={4} />
      <Typography sx={{ mt: 1.25, fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>{label}</Typography>
    </Box>
  );
}
