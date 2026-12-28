import { createTheme } from '@mui/material/styles';
import { colors, CONTROL_HEIGHT, cssVariables, fontFamily, fontSizes, radii, shadows } from './tokens';

/**
 * The ExoBook MUI theme, built from theme/tokens.js. Every MUI component in the app gets its look here, so
 * screens only lay things out:
 *   Button   contained = primary (navy) · outlined = secondary · color="secondary" = accent (yellow) · color="error" = danger
 *   Chip     semantic colors are soft badges (tint behind, dark text on top); color="primary" stays solid navy
 *   Fields   outlined fields have their label above the box
 */
const tone = (name) => ({ main: colors[name].main, dark: colors[name].text, light: colors[name].border, contrastText: '#FFFFFF' });
const transition = 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease';
const popupPaper = {
  borderRadius: radii.md,
  border: `1px solid ${colors.border}`,
  boxShadow: shadows.lg,
};
const softChip = (name) => ({ backgroundColor: colors[name].soft, color: colors[name].text, '& .MuiChip-icon': { color: colors[name].main } });
const outlinedChip = (name) => ({ backgroundColor: colors.surface, color: colors[name].text, borderColor: colors[name].border });

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: colors.navy, light: colors.navyLight, dark: colors.navyDark, contrastText: '#FFFFFF' },
    secondary: { main: colors.yellow, light: '#FEE48A', dark: colors.yellowDark, contrastText: colors.navy },
    success: tone('success'),
    warning: tone('warning'),
    error: tone('danger'),
    info: tone('info'),
    background: { default: colors.app, paper: colors.surface },
    text: { primary: colors.text, secondary: colors.textSecondary },
    divider: colors.border,
    action: { hover: colors.hover },
  },
  typography: {
    fontFamily,
    h4: { fontWeight: 700, fontSize: fontSizes['3xl'], letterSpacing: '-0.02em', lineHeight: 1.25 },
    h5: { fontWeight: 700, fontSize: fontSizes['3xl'], letterSpacing: '-0.02em', lineHeight: 1.25 },
    h6: { fontWeight: 600, fontSize: fontSizes.xl, letterSpacing: '-0.01em', lineHeight: 1.35 },
    subtitle1: { fontSize: fontSizes.lg, fontWeight: 600 },
    subtitle2: { fontSize: fontSizes.base, fontWeight: 600 },
    body1: { fontSize: fontSizes.base },
    body2: { fontSize: fontSizes.base },
    caption: { fontSize: fontSizes.xs },
    button: { textTransform: 'none', fontWeight: 600, fontSize: fontSizes.base },
  },
  shape: { borderRadius: radii.md },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        ':root': cssVariables,
        body: { fontSize: fontSizes.base, color: colors.text, backgroundColor: colors.app },
      },
    },

    // ------------------------------------------------------------ buttons
    MuiButton: {
      defaultProps: { disableElevation: true, size: 'small' },
      styleOverrides: {
        root: {
          minHeight: CONTROL_HEIGHT,
          padding: '6px 14px',
          borderRadius: radii.md,
          fontSize: fontSizes.base,
          lineHeight: 1.4,
          whiteSpace: 'nowrap',
          transition,
          '&.Mui-focusVisible': { boxShadow: shadows.focus },
        },
        startIcon: { marginRight: 6 },
        contained: {
          boxShadow: shadows.sm,
          '&.Mui-disabled': { backgroundColor: colors.subtle, color: colors.textMuted },
        },
        containedPrimary: {
          boxShadow: '0 1px 2px rgba(38, 39, 85, 0.24)',
          '&:hover': { backgroundColor: colors.navyLight, boxShadow: '0 4px 12px rgba(38, 39, 85, 0.22)' },
          '&:active': { backgroundColor: colors.navyDark },
        },
        containedSecondary: { color: colors.navy, '&:hover': { backgroundColor: colors.yellowDark } },
        containedError: { '&:hover': { backgroundColor: colors.danger.text } },
        containedWarning: { backgroundColor: colors.warning.text, '&:hover': { backgroundColor: '#7E4A08' } },
        containedSuccess: { backgroundColor: colors.success.text, '&:hover': { backgroundColor: '#0B6340' } },
        outlined: { backgroundColor: colors.surface, '&.Mui-disabled': { borderColor: colors.border, color: colors.textMuted } },
        outlinedPrimary: {
          color: colors.navy,
          borderColor: colors.borderStrong,
          '&:hover': { backgroundColor: colors.navySoft, borderColor: colors.navyLight },
        },
        outlinedError: {
          color: colors.danger.text,
          borderColor: colors.danger.border,
          '&:hover': { backgroundColor: colors.danger.soft, borderColor: colors.danger.main },
        },
        outlinedWarning: { color: colors.warning.text, borderColor: colors.warning.border },
        outlinedSuccess: { color: colors.success.text, borderColor: colors.success.border },
        textPrimary: { '&:hover': { backgroundColor: colors.navySoft } },
        textError: { color: colors.danger.text },
      },
    },
    MuiIconButton: {
      defaultProps: { size: 'small' },
      styleOverrides: {
        root: {
          padding: 6,
          borderRadius: radii.sm,
          transition,
          '&:hover': { backgroundColor: colors.subtle },
          '&.Mui-focusVisible': { boxShadow: shadows.focus },
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: { height: CONTROL_HEIGHT, padding: 3, gap: 2, borderRadius: radii.md, backgroundColor: colors.subtle },
        grouped: { border: 'none !important', borderRadius: `${radii.sm}px !important`, margin: '0 !important' },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          color: colors.textSecondary,
          textTransform: 'none',
          fontWeight: 500,
          padding: '4px 10px',
          transition,
          '&:hover': { backgroundColor: colors.border },
          '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: colors.surface, color: colors.navy, fontWeight: 600, boxShadow: shadows.sm },
        },
      },
    },

    // ------------------------------------------------------------ surfaces
    MuiCard: {
      styleOverrides: {
        root: { boxShadow: shadows.sm, border: `1px solid ${colors.border}`, borderRadius: radii.lg },
      },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiMenu: {
      styleOverrides: { paper: { ...popupPaper, marginTop: 4 }, list: { padding: 6 } },
    },
    MuiPopover: { styleOverrides: { paper: popupPaper } },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          minHeight: 36,
          borderRadius: radii.sm,
          fontSize: fontSizes.base,
          padding: '7px 12px',
          '&:hover': { backgroundColor: colors.hover },
          '&.Mui-selected': { backgroundColor: colors.navySoft, color: colors.navy, fontWeight: 600 },
          '&.Mui-selected:hover, &.Mui-selected.Mui-focusVisible': { backgroundColor: '#E4E4F2' },
        },
      },
    },
    MuiDialog: { styleOverrides: { paper: { borderRadius: radii.lg, boxShadow: shadows.lg } } },
    MuiBackdrop: {
      styleOverrides: { root: { '&:not(.MuiBackdrop-invisible)': { backgroundColor: 'rgba(27, 28, 61, 0.42)' } } },
    },
    MuiDialogTitle: { styleOverrides: { root: { padding: '20px 24px 12px', fontSize: fontSizes.xl, fontWeight: 600 } } },
    MuiDialogContent: { styleOverrides: { root: { padding: '8px 24px 20px' } } },
    MuiDialogContentText: { styleOverrides: { root: { fontSize: fontSizes.base, color: colors.textBody } } },
    MuiDialogActions: { styleOverrides: { root: { padding: '14px 24px', gap: 4, borderTop: `1px solid ${colors.border}` } } },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: colors.navyDark, fontSize: fontSizes.xs, fontWeight: 500, padding: '6px 10px', borderRadius: radii.sm },
        arrow: { color: colors.navyDark },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: radii.md, fontSize: fontSizes.base, alignItems: 'center' },
        standardSuccess: { backgroundColor: colors.success.soft, color: colors.success.text, border: `1px solid ${colors.success.border}` },
        standardWarning: { backgroundColor: colors.warning.soft, color: colors.warning.text, border: `1px solid ${colors.warning.border}` },
        standardError: { backgroundColor: colors.danger.soft, color: colors.danger.text, border: `1px solid ${colors.danger.border}` },
        standardInfo: { backgroundColor: colors.info.soft, color: colors.info.text, border: `1px solid ${colors.info.border}` },
      },
    },

    // ------------------------------------------------------------ tables
    MuiTableHead: {
      styleOverrides: {
        root: {
          backgroundColor: colors.app,
          '& .MuiTableCell-root': {
            fontWeight: 600,
            fontSize: fontSizes.sm,
            color: colors.textBody,
            whiteSpace: 'nowrap',
            backgroundColor: colors.app,
            borderBottom: `1px solid ${colors.border}`,
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { padding: '12px 16px', fontSize: fontSizes.base, borderBottom: `1px solid ${colors.borderSubtle}`, fontVariantNumeric: 'tabular-nums' },
        sizeSmall: { padding: '10px 12px' },
        alignRight: { whiteSpace: 'nowrap' }, // amounts stay on one line
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 0.12s ease',
          '&.MuiTableRow-hover:hover': { backgroundColor: colors.hover },
          '&:last-child > td': { borderBottom: 0 },
        },
      },
    },
    MuiTableSortLabel: { styleOverrides: { root: { verticalAlign: 'top', '&.Mui-active': { color: colors.navy } }, icon: { fontSize: 16 } } },
    MuiTablePagination: {
      styleOverrides: {
        root: { fontSize: fontSizes.sm }, selectLabel: { fontSize: fontSizes.sm }, displayedRows: { fontSize: fontSizes.sm }, select: { fontSize: fontSizes.sm },
      },
    },

    // ------------------------------------------------------------ fields: the label sits above the box
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiInputLabel: {
      defaultProps: { shrink: true },
      styleOverrides: {
        root: { fontSize: fontSizes.sm },
        outlined: {
          position: 'static',
          transform: 'none',
          maxWidth: '100%',
          marginBottom: 6,
          lineHeight: 1.4,
          fontSize: fontSizes.sm,
          fontWeight: 500,
          color: colors.textBody,
          pointerEvents: 'auto',
          '&.Mui-focused': { color: colors.navy },
          '&.Mui-error': { color: colors.danger.text },
          '&.Mui-disabled': { color: colors.textSecondary },
        },
      },
    },
    MuiFormLabel: { styleOverrides: { asterisk: { color: colors.danger.main, lineHeight: 1 } } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          minHeight: 40,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          transition,
          // no notch: the label is not on the border
          '& .MuiOutlinedInput-notchedOutline': { top: 0, borderColor: colors.borderStrong, transition, '& legend': { display: 'none' } },
          '&:hover:not(.Mui-disabled):not(.Mui-error) .MuiOutlinedInput-notchedOutline': { borderColor: colors.textMuted },
          '&.Mui-focused': { boxShadow: shadows.focus },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderWidth: 1, borderColor: colors.navy },
          '&.Mui-error.Mui-focused': { boxShadow: '0 0 0 3px rgba(220, 82, 82, 0.16)' },
          '&.Mui-disabled': { backgroundColor: colors.app },
          '&.Mui-disabled .MuiOutlinedInput-notchedOutline': { borderColor: colors.border },
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: { fontSize: fontSizes.base, '&.Mui-disabled': { color: colors.textBody } },
        input: { '&.Mui-disabled': { WebkitTextFillColor: colors.textBody }, '&::placeholder': { color: colors.textMuted, opacity: 1 } },
      },
    },
    MuiInput: {
      styleOverrides: { underline: { '&:before': { borderColor: colors.border }, '&.Mui-disabled:before': { borderBottomStyle: 'none' } } },
    },
    MuiFormHelperText: { styleOverrides: { root: { marginLeft: 0, marginTop: 5, fontSize: fontSizes.xs } } },
    MuiAutocomplete: {
      styleOverrides: {
        paper: { ...popupPaper, marginTop: 4 },
        listbox: { padding: 6, fontSize: fontSizes.base },
        option: { minHeight: 36, borderRadius: radii.sm, '&.Mui-focused': { backgroundColor: `${colors.hover} !important` } },
      },
    },
    MuiCheckbox: {
      defaultProps: { size: 'small' },
      styleOverrides: { root: { padding: 4, color: colors.textMuted, '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: colors.navy } } },
    },
    MuiRadio: { defaultProps: { size: 'small' }, styleOverrides: { root: { padding: 4, color: colors.textMuted } } },
    MuiSwitch: {
      styleOverrides: {
        switchBase: { '&.Mui-checked + .MuiSwitch-track': { opacity: 1 } },
        track: { opacity: 1, backgroundColor: colors.borderStrong },
        thumb: { boxShadow: shadows.sm },
      },
    },
    MuiFormControlLabel: { styleOverrides: { label: { fontSize: fontSizes.base } } },

    // ------------------------------------------------------------ badges and tabs
    MuiChip: {
      defaultProps: { size: 'small' },
      styleOverrides: {
        root: { fontSize: fontSizes.xs, fontWeight: 600, height: 24, borderRadius: radii.sm },
        filled: {
          '&.MuiChip-colorDefault': { backgroundColor: colors.subtle, color: colors.textBody },
          '&.MuiChip-colorSuccess': softChip('success'),
          '&.MuiChip-colorWarning': softChip('warning'),
          '&.MuiChip-colorError': softChip('danger'),
          '&.MuiChip-colorInfo': softChip('info'),
        },
        outlined: {
          borderColor: colors.borderStrong,
          '&.MuiChip-colorSuccess': outlinedChip('success'),
          '&.MuiChip-colorWarning': outlinedChip('warning'),
          '&.MuiChip-colorError': outlinedChip('danger'),
          '&.MuiChip-colorInfo': outlinedChip('info'),
        },
      },
    },
    MuiTabs: {
      defaultProps: { variant: 'scrollable', scrollButtons: 'auto' },
      styleOverrides: {
        root: { minHeight: 44 },
        indicator: { height: 3, borderRadius: '3px 3px 0 0', backgroundColor: colors.yellow },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 44,
          minWidth: 0,
          padding: '10px 16px',
          textTransform: 'none',
          fontSize: fontSizes.base,
          fontWeight: 500,
          color: colors.textSecondary,
          transition,
          '&:hover': { color: colors.navy },
          '&.Mui-selected': { color: colors.navy, fontWeight: 600 },
        },
      },
    },
    MuiBreadcrumbs: { styleOverrides: { separator: { marginLeft: 6, marginRight: 6 } } },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: radii.pill, backgroundColor: colors.subtle } } },
  },
});
