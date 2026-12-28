import { Box, Tooltip } from '@mui/material';

/**
 * A ribbon across the top right corner of a form: WON, LOST, CREDITED ... The container needs position: relative
 * (the sheet of FormView has it). `wide` for longer texts; `title` is the tooltip.
 */
export default function CornerRibbon({ label, color, title, wide = false }) {
  const size = wide ? 150 : 120;
  return (
    <Box sx={{ position: 'absolute', top: 0, right: 0, width: size, height: size, overflow: 'hidden', pointerEvents: 'none', zIndex: 2 }}>
      <Tooltip title={title || label}>
        <Box sx={{
          position: 'absolute', top: wide ? 38 : 26, right: wide ? -46 : -34, width: wide ? 210 : 160, transform: 'rotate(45deg)',
          textAlign: 'center', bgcolor: color, color: 'var(--text-inverse)', fontSize: 'var(--font-xs)', fontWeight: 700,
          letterSpacing: wide ? 'normal' : '0.06em', py: 0.4, boxShadow: 'var(--shadow-sm)', pointerEvents: 'auto',
        }}>
          {label}
        </Box>
      </Tooltip>
    </Box>
  );
}
