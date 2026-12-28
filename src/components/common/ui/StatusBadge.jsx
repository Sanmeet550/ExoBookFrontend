import { Box } from '@mui/material';

/**
 * StatusBadge: one look for every document status (soft tint, dark text, dot).
 *   <StatusBadge label="Posted" />                 the tone follows the label (STATUS_TONES)
 *   <StatusBadge label="Counting" color="info" />  or an MUI color name, for labels not listed
 */
const TONES = {
  success: { color: 'var(--success-text)', bgcolor: 'var(--success-soft)', dot: 'var(--success)' },
  warning: { color: 'var(--warning-text)', bgcolor: 'var(--warning-soft)', dot: 'var(--warning)' },
  error: { color: 'var(--danger-text)', bgcolor: 'var(--danger-soft)', dot: 'var(--danger)' },
  info: { color: 'var(--info-text)', bgcolor: 'var(--info-soft)', dot: 'var(--info)' },
  primary: { color: 'var(--color-primary)', bgcolor: 'var(--color-primary-soft)', dot: 'var(--color-primary)' },
  default: { color: 'var(--text-body)', bgcolor: 'var(--bg-subtle)', dot: 'var(--text-muted)' },
};

const LABELS = {
  success: ['done', 'posted', 'paid', 'success', 'completed', 'finished', 'sent', 'won', 'passed', 'active', 'installed', 'open period'],
  warning: ['pending', 'waiting', 'waiting another operation', 'waiting approval', 'to approve', 'in progress', 'to close',
    'partially available', 'partially paid', 'on hold', 'closing', 'to do'],
  error: ['cancelled', 'canceled', 'failed', 'error', 'lost', 'overdue', 'rejected', 'bounced', 'blocked'],
  info: ['draft', 'quotation', 'quotation sent', 'request for quotation', 'counting', 'running', 'new'],
  primary: ['confirmed', 'approved', 'ready', 'sales order', 'purchase order'],
};
const TONE_OF_LABEL = new Map(Object.entries(LABELS).flatMap(([tone, labels]) => labels.map((label) => [label, tone])));

/** Tone of a status label; null when the label is not a known status. */
export const statusTone = (label) => TONE_OF_LABEL.get(String(label ?? '').trim().toLowerCase()) || null;

export default function StatusBadge({ label, color = 'default' }) {
  const tone = TONES[statusTone(label) || color] || TONES.default;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex', alignItems: 'center', gap: 0.75, height: 24, px: 1.25, borderRadius: 'var(--radius-pill)',
        fontSize: 'var(--font-xs)', fontWeight: 600, whiteSpace: 'nowrap', color: tone.color, bgcolor: tone.bgcolor,
      }}
    >
      <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: tone.dot, flexShrink: 0 }} />
      {label}
    </Box>
  );
}
