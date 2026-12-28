import { Box, Card, Tooltip, Typography } from '@mui/material';

const DEFAULT_COLOR = '#262755';
const cardSx = { p: 2.5, height: '100%' };

const formatValue = (value, suffix) => `${Number.isInteger(value) ? value : value.toFixed(1)}${suffix}`;

function EmptyChart() {
  return <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', py: 3, textAlign: 'center' }}>No data for this period.</Typography>;
}

export function ChartCard({ title, children }) {
  return (
    <Card sx={cardSx}>
      <Typography sx={{ fontWeight: 600, fontSize: 'var(--font-lg)', color: 'var(--text-primary)', mb: 2.5 }}>{title}</Typography>
      {children}
    </Card>
  );
}

/** Horizontal bars for categories (stage, priority, team, agent ...). */
export function HorizontalBarChart({ points = [], suffix = '' }) {
  const max = Math.max(...points.map((point) => point.value), 0);
  if (max === 0) return <EmptyChart />;
  return (
    <Box>
      {points.map((point) => (
        <Box key={point.label} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.25 }}>
          <Typography noWrap sx={{ width: 120, flexShrink: 0, fontSize: 'var(--font-sm)', color: 'var(--text-body)' }} title={point.label}>{point.label}</Typography>
          <Box sx={{ flexGrow: 1, height: 10, bgcolor: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)', overflow: 'hidden' }}>
            <Box sx={{ width: `${(point.value / max) * 100}%`, height: '100%', bgcolor: point.color || DEFAULT_COLOR, borderRadius: 'var(--radius-sm)' }} />
          </Box>
          <Typography sx={{ width: 48, flexShrink: 0, textAlign: 'right', fontSize: 'var(--font-sm)', fontWeight: 600, color: 'var(--text-primary)' }}>
            {formatValue(point.value, suffix)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

/** Vertical columns for a time series (one column per day). */
export function ColumnChart({ points = [], color = DEFAULT_COLOR }) {
  const max = Math.max(...points.map((point) => point.value), 0);
  if (max === 0) return <EmptyChart />;
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: '3px', height: 160 }}>
        {points.map((point) => (
          <Tooltip key={point.label} title={`${point.label}: ${formatValue(point.value, '')}`} arrow>
            <Box sx={{ flex: 1, minWidth: 3, height: `${Math.max((point.value / max) * 100, 2)}%`, bgcolor: color, borderRadius: '2px 2px 0 0' }} />
          </Tooltip>
        ))}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.5 }}>
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)' }}>{points[0].label}</Typography>
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)' }}>{points[points.length - 1].label}</Typography>
      </Box>
    </Box>
  );
}
