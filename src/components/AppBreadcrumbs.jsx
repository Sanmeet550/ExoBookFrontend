import { Breadcrumbs, Link, Typography } from '@mui/material';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';

const cleanLabel = (text) => {
  if (typeof text !== 'string') return text;
  return text.replace(/^Edit\s*\((.*)\)$/i, '$1').replace(/^Edit\s+/i, '');
};
const textSx = { fontSize: 'var(--font-sm)', fontWeight: 500 };

/**
 * AppBreadcrumbs: the trail above a page or form title.
 * items: Array of { label: string, onClick?: () => void }. The last one is the current page (plain text)
 * unless linkLast: the current record is then the title below the trail.
 */
export default function AppBreadcrumbs({ items = [], linkLast = false }) {
  if (!items.length) return null;

  return (
    <Breadcrumbs
      separator={<NavigateNextIcon sx={{ fontSize: 15, color: 'var(--text-muted)' }} />}
      aria-label="breadcrumb"
      sx={{ mb: 0.25, '& .MuiBreadcrumbs-separator': { mx: 0.5 } }}
    >
      {items.map((item, index) => {
        const isCurrent = !linkLast && index === items.length - 1;
        const label = cleanLabel(item.label);
        if (isCurrent || !item.onClick) {
          return (
            <Typography key={index} sx={{ ...textSx, color: isCurrent ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
              {label}
            </Typography>
          );
        }
        return (
          <Link
            key={index}
            component="button"
            type="button"
            underline="hover"
            onClick={item.onClick}
            sx={{ ...textSx, color: 'var(--text-secondary)', '&:hover, &:focus-visible': { color: 'var(--color-primary)' } }}
          >
            {label}
          </Link>
        );
      })}
    </Breadcrumbs>
  );
}
