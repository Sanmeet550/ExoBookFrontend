import { Box } from '@mui/material';
import { Check as CheckIcon } from '@mui/icons-material';

/**
 * StatusSteps: where a document stands in its workflow, e.g. Draft › Waiting › Ready › Done.
 * steps: [{ value, label }] in order; current: the value of the record's state. Display only.
 */
export default function StatusSteps({ steps = [], current }) {
  const currentIndex = steps.findIndex((step) => step.value === current);
  return (
    <Box
      role="list"
      aria-label="Status"
      sx={{ display: 'inline-flex', alignItems: 'center', p: '3px', gap: '2px', maxWidth: '100%', overflowX: 'auto', bgcolor: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}
    >
      {steps.map((step, index) => {
        const isCurrent = index === currentIndex;
        const isDone = currentIndex !== -1 && index < currentIndex;
        return (
          <Box
            key={step.value}
            role="listitem"
            aria-current={isCurrent ? 'step' : undefined}
            sx={{
              display: 'inline-flex', alignItems: 'center', gap: 0.5, height: 30, px: 1.5, borderRadius: 'var(--radius-sm)',
              fontSize: 'var(--font-sm)', fontWeight: isCurrent ? 600 : 500, whiteSpace: 'nowrap',
              color: isCurrent ? 'var(--text-inverse)' : isDone ? 'var(--text-body)' : 'var(--text-secondary)',
              bgcolor: isCurrent ? 'var(--color-primary)' : 'transparent',
            }}
          >
            {isDone && <CheckIcon sx={{ fontSize: 15, color: 'var(--success)' }} />}
            {step.label}
          </Box>
        );
      })}
    </Box>
  );
}
