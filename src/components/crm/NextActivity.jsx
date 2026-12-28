import { Box, Tooltip, Typography } from '@mui/material';
import { ActivityIcon } from '../common/ActivityPanel';
import { deadlineState, deadlineText, STATE_COLORS } from '../../services/resources/activityService';
import { formatDate } from '../../utils/dateTime';

/**
 * A lead's next planned activity in the list and on kanban cards (red overdue, amber today, green later),
 * from the values the server sends with each row: activity_date_deadline, activity_summary,
 * activity_category, activity_count.
 */
export default function NextActivity({ record, compact = false }) {
  const deadline = record?.activity_date_deadline;
  if (!deadline) {
    return compact ? null : <Typography component="span" sx={{ fontSize: 'inherit', color: 'var(--border-strong)' }}>—</Typography>;
  }
  const colors = STATE_COLORS[deadlineState(deadline)] || STATE_COLORS.planned;
  const more = (record.activity_count || 1) - 1;
  const tip = `${record.activity_summary} · ${formatDate(deadline)}${more > 0 ? ` (+${more} more)` : ''}`;
  return (
    <Tooltip title={tip}>
      <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: colors.color, minWidth: 0 }}>
        <ActivityIcon category={record.activity_category} sx={{ fontSize: compact ? 'var(--font-base)' : 'var(--font-lg)' }} />
        <Typography component="span" sx={{ fontSize: compact ? 'var(--font-sm)' : 'var(--font-base)', fontWeight: 600, whiteSpace: 'nowrap',
          overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {compact ? deadlineText(deadline) : `${deadlineText(deadline)} · ${record.activity_summary}`}
        </Typography>
      </Box>
    </Tooltip>
  );
}
