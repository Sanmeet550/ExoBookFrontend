import { Box, Typography } from '@mui/material';

/** FormSection: a heading with a divider that starts a group of form fields. */
export default function FormSection({ title, children = null }) {
  return (
    <Box sx={{ width: '100%' }}>
      <Typography
        component="h2"
        sx={{ mt: 1, pb: 1.25, fontSize: 'var(--font-lg)', fontWeight: 600, color: 'var(--color-primary)', borderBottom: '1px solid var(--border-color)' }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  );
}
