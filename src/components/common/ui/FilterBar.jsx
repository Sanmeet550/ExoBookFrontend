import { Box } from '@mui/material';

/** FilterBar: the filters above a report or list. Field labels are above their boxes, so everything lines up at the bottom. */
export default function FilterBar({ children }) {
  return (
    <Box
      sx={{
        display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: 1.5, mb: 2.5,
        '& > .MuiTypography-root, & > .MuiFormControlLabel-root, & > .MuiChip-root, & > .MuiButton-root': { minHeight: 40 },
        '& > .MuiTypography-root': { display: 'flex', alignItems: 'center', columnGap: '0.35em', flexWrap: 'wrap' },
      }}
    >
      {children}
    </Box>
  );
}
