import { Box, Button, CircularProgress, IconButton, Tooltip, Typography } from '@mui/material';
import {
  Add as AddIcon,
  Close as CloseIcon,
  NavigateBefore as NavigateBeforeIcon,
  NavigateNext as NavigateNextIcon,
  SaveOutlined as SaveIcon,
} from '@mui/icons-material';
import AppBreadcrumbs from '../AppBreadcrumbs';

/**
 * FormViewToolbar: the header of every form, sticky under the top bar.
 *
 *   Leads › Imports                                  [stat buttons]  1/80 ‹ ›  [New]
 *   Acme Pvt   [Save] [Discard] (when changed)       [workflow actions, status]
 *
 *   Left   breadcrumb (ancestors, parent), the record's name, Save and Discard while there are unsaved changes
 *   Right  smart buttons (statSlot), record counter and < >, New, workflow buttons and status (extraRightSlot)
 */
export default function FormViewToolbar({
  onNew,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  currentIndex = -1,
  totalRecords = 0,
  onSave,
  onDiscard,
  isDirty = false,
  saving = false,
  disabled = false,
  recordName = '',
  parentBreadcrumb = null,
  ancestors = [],
  statSlot = null,
  extraRightSlot = null,
}) {
  const crumbs = [...ancestors, ...(parentBreadcrumb ? [parentBreadcrumb] : [])];
  return (
    <Box
      sx={{
        // Sticky under the top bar, on the page background so the form scrolls beneath it
        position: { xs: 'static', md: 'sticky' },
        top: 'var(--header-height)',
        zIndex: (theme) => theme.zIndex.appBar - 1,
        bgcolor: 'background.default',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        columnGap: 2,
        rowGap: 1.25,
        py: 1.5,
        mt: -1.5,
        mb: 1,
      }}
    >
      {/* ================= LEFT: breadcrumb, record name, Save / Discard ================= */}
      <Box sx={{ minWidth: 0, flex: '1 1 260px' }}>
        <AppBreadcrumbs items={crumbs} linkLast />
        <Box sx={{ display: 'flex', alignItems: 'center', columnGap: 2, rowGap: 1, flexWrap: { xs: 'wrap', sm: 'nowrap' }, minHeight: 36 }}>
          <Typography component="h1" variant="h5" noWrap title={recordName || 'New'} sx={{ minWidth: 0 }}>
            {recordName || 'New'}
          </Typography>

          {isDirty && (
            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
              <Button
                variant="contained"
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
                onClick={onSave}
                disabled={disabled || saving}
              >
                Save
              </Button>
              <Tooltip title="Discard changes" arrow>
                <span>
                  <Button variant="outlined" startIcon={<CloseIcon />} onClick={onDiscard} disabled={disabled || saving}>
                    Discard
                  </Button>
                </span>
              </Tooltip>
            </Box>
          )}
        </Box>
      </Box>

      {/* ================= RIGHT: smart buttons, workflow, record navigation, New ================= */}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', justifyContent: { xs: 'flex-start', md: 'flex-end' }, gap: 1 }}>
        {statSlot}
        {extraRightSlot}

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, color: 'var(--text-body)' }}>
          {totalRecords > 0 && currentIndex !== -1 && (
            <Typography sx={{ mx: 0.5, fontSize: 'var(--font-sm)', fontWeight: 500, whiteSpace: 'nowrap', userSelect: 'none', fontVariantNumeric: 'tabular-nums' }}>
              {currentIndex + 1}/{totalRecords}
            </Typography>
          )}
          <Tooltip title={hasPrev ? 'Previous record' : 'No previous record'} arrow>
            <span>
              <IconButton aria-label="Previous record" onClick={onPrev} disabled={!hasPrev || disabled || saving} sx={{ color: 'inherit' }}>
                <NavigateBeforeIcon sx={{ fontSize: 20 }} />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title={hasNext ? 'Next record' : 'No next record'} arrow>
            <span>
              <IconButton aria-label="Next record" onClick={onNext} disabled={!hasNext || disabled || saving} sx={{ color: 'inherit' }}>
                <NavigateNextIcon sx={{ fontSize: 20 }} />
              </IconButton>
            </span>
          </Tooltip>
        </Box>

        {/* New (hidden without the Create right) */}
        {onNew && (
          <Button variant="outlined" startIcon={<AddIcon />} onClick={onNew} disabled={disabled || saving}>
            New
          </Button>
        )}
      </Box>
    </Box>
  );
}
