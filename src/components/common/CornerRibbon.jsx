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
          textAlign: 'center', bgcolor: color, color: '#FFF', fontSize: wide ? '0.65rem' : '0.72rem', fontWeight: 800,
          letterSpacing: wide ? '0.06em' : '0.12em', py: 0.4, boxShadow: '0 1px 3px rgba(0,0,0,0.2)', pointerEvents: 'auto',
        }}>
          {label}
        </Box>
      </Tooltip>
    </Box>
  );
}
