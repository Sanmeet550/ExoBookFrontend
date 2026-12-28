import React from 'react';
import { Box, Typography, Tooltip, CircularProgress } from '@mui/material';
import {
  EmojiEvents as TrophyIcon,
  NavigateNext as ChevronIcon,
  Check as CheckIcon,
} from '@mui/icons-material';

/**
 * StatusProgression
 *
 * Modern line statusbar progression component for CRM stages.
 * - Sleek line statusbar layout with connected stages and chevron flow
 * - Bottom progression indicator line displaying pipeline completion %
 * - Active stage: distinct brand highlight pill (#262755) with contrast text & pulsing dot/spinner
 * - Completed stages: elegant slate styling with emerald checkmark
 * - Upcoming stages: clean light slate with subtle hover states
 * - Won stage: distinguished with gold trophy icon
 * - 100% preserves original click, hover, loading, and disabled functionality
 */
export default function StatusProgression({
  stages = [],
  currentStageId = null,
  onStageChange,
  loading = false,
  disabled = false,
}) {
  if (!stages || stages.length === 0) return null;

  // Normalize IDs to numbers for reliable comparison
  const normalizedCurrentId =
    currentStageId !== null && currentStageId !== undefined
      ? Number(currentStageId)
      : null;

  const currentIndex = stages.findIndex(
    (s) => Number(s.id) === normalizedCurrentId
  );

  // Calculate progression percentage for the status line (0 to 100)
  const progressPercent =
    stages.length > 0 && currentIndex >= 0
      ? Math.min(100, Math.round(((currentIndex + 1) / stages.length) * 100))
      : 0;

  return (
    <Box
      sx={{
        position: 'relative',
        display: 'inline-flex',
        flexDirection: 'column',
        bgcolor: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        boxShadow: 'var(--shadow-sm)',
        maxWidth: '100%',
        overflow: 'hidden',
      }}
    >
      {/* Main Statusbar Items Row */}
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          overflowX: 'auto',
          maxWidth: '100%',
          py: '3px',
          px: '4px',
          gap: 0.5,
          '&::-webkit-scrollbar': { height: 3 },
          '&::-webkit-scrollbar-thumb': { bgcolor: 'var(--border-strong)', borderRadius: 2 },
        }}
      >
        {stages.map((stage, idx) => {
          const isActive = Number(stage.id) === normalizedCurrentId;
          const isCompleted = currentIndex !== -1 && idx < currentIndex;
          const isWon = Boolean(stage.is_won);
          const isUpdating = loading && isActive;
          const isClickable = !isActive && !disabled && !loading;

          // Colors & styling based on state
          let bg = 'transparent';
          let textColor = 'var(--text-secondary)';
          let fontWeight = 500;
          let hoverBg = 'var(--bg-subtle)';

          if (isActive) {
            bg = 'var(--color-primary)';
            textColor = 'var(--text-inverse)';
            fontWeight = 600;
            hoverBg = 'var(--color-primary)';
          } else if (isCompleted) {
            textColor = 'var(--text-body)';
            fontWeight = 600;
            hoverBg = 'var(--bg-subtle)';
          }

          return (
            <React.Fragment key={stage.id}>
              {/* Chevron Arrow Divider between stages */}
              {idx > 0 && (
                <ChevronIcon
                  sx={{
                    fontSize: 16,
                    color: isCompleted || isActive ? 'var(--text-muted)' : 'var(--border-strong)',
                    mx: -0.25,
                    flexShrink: 0,
                    transition: 'color 0.15s ease',
                  }}
                />
              )}

              <Tooltip
                title={`${stage.name}${
                  isActive
                    ? ' (Current)'
                    : isCompleted
                    ? ' (Completed)'
                    : ''
                }`}
                arrow
              >
                <span>
                  <Box
                    component="button"
                    type="button"
                    onClick={() => {
                      if (isClickable && onStageChange) {
                        onStageChange(Number(stage.id));
                      }
                    }}
                    disabled={disabled || loading}
                    sx={{
                      appearance: 'none',
                      fontFamily: 'inherit',
                      position: 'relative',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 0.6,
                      height: 32,
                      px: 1.25,
                      borderRadius: 'var(--radius-sm)',
                      border: 'none',
                      bgcolor: bg,
                      color: textColor,
                      cursor: isClickable ? 'pointer' : 'default',
                      userSelect: 'none',
                      boxShadow: isActive
                        ? 'var(--shadow-sm)'
                        : 'none',
                      transition:
                        'background-color 0.18s ease, color 0.18s ease, box-shadow 0.18s ease, transform 0.1s ease',
                      pointerEvents: disabled || loading ? 'none' : 'auto',
                      '&:hover': {
                        bgcolor: isClickable ? hoverBg : bg,
                        color: isClickable ? 'var(--text-primary)' : textColor,
                      },
                      '&:focus-visible': {
                        outline: '2px solid var(--color-primary)',
                        outlineOffset: 1,
                      },
                      '&:disabled': {
                        opacity: 1,
                        cursor: 'default',
                      },
                    }}
                  >
                    {/* Status Leading Icon */}
                    {isUpdating ? (
                      <CircularProgress
                        size={11}
                        sx={{ color: 'var(--text-inverse)', flexShrink: 0 }}
                      />
                    ) : isActive ? (
                      <Box
                        sx={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          bgcolor: 'var(--color-secondary)',
                          flexShrink: 0,
                        }}
                      />
                    ) : isCompleted ? (
                      <CheckIcon
                        sx={{
                          fontSize: 14,
                          color: 'var(--success-text)',
                          flexShrink: 0,
                          strokeWidth: 1,
                        }}
                      />
                    ) : (
                      <Box
                        sx={{
                          width: 5,
                          height: 5,
                          borderRadius: '50%',
                          bgcolor: 'var(--border-strong)',
                          flexShrink: 0,
                        }}
                      />
                    )}

                    {/* Won Trophy */}
                    {isWon && !isUpdating && (
                      <TrophyIcon
                        sx={{
                          fontSize: 'var(--font-base)',
                          color: isActive
                            ? 'var(--color-secondary)'
                            : isCompleted
                            ? 'var(--warning-text)'
                            : 'var(--text-muted)',
                          flexShrink: 0,
                        }}
                      />
                    )}

                    {/* Stage Name */}
                    <Typography
                      component="span"
                      sx={{
                        fontSize: 'var(--font-base)',
                        fontWeight: fontWeight,
                        whiteSpace: 'nowrap',
                        letterSpacing: 'normal',
                        lineHeight: 1,
                      }}
                    >
                      {stage.name}
                    </Typography>
                  </Box>
                </span>
              </Tooltip>
            </React.Fragment>
          );
        })}
      </Box>

      {/* Sleek Line Progression Bar at Bottom */}
      <Box
        sx={{
          height: 2.5,
          bgcolor: 'var(--bg-subtle)',
          width: '100%',
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            height: '100%',
            width: `${progressPercent}%`,
            bgcolor: 'var(--color-primary)',
            transition: 'width 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        />
      </Box>
    </Box>
  );
}
