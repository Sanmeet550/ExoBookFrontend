import { Box, Typography } from '@mui/material';
import AppBreadcrumbs from '../../AppBreadcrumbs';

/**
 * PageHeader: title and subtitle of a screen on the left, its actions on the right (they wrap below on small screens).
 * breadcrumbs are shown only when they lead somewhere (a clickable crumb): the top bar already names module and screen.
 */
export default function PageHeader({ title, subtitle, breadcrumbs = [], titleAdornment = null, actions = null }) {
  const showCrumbs = breadcrumbs.some((crumb) => crumb.onClick);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2, mb: 2.5 }}>
      <Box sx={{ minWidth: 0, flex: '1 1 280px' }}>
        {showCrumbs && <AppBreadcrumbs items={breadcrumbs} />}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography component="h1" variant="h5">{title}</Typography>
          {titleAdornment}
        </Box>
        {subtitle && (
          <Typography sx={{ mt: 0.5, fontSize: 'var(--font-base)', color: 'var(--text-secondary)', maxWidth: 760 }}>{subtitle}</Typography>
        )}
      </Box>
      {actions && <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>{actions}</Box>}
    </Box>
  );
}
