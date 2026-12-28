/**
 * ExoBook design tokens: the single source of colors, type, radii, shadows and layout sizes.
 *
 * theme/index.js builds the MUI theme from them and publishes each one as a CSS variable on :root, so any
 * component can write e.g. sx={{ color: 'var(--text-secondary)', fontSize: 'var(--font-sm)' }}.
 *
 * Rules of use
 * - Navy  = actions and emphasis (primary buttons, headings, links).
 * - Yellow = "you are here" (active menu, active tab, selected row) and rare accents.
 * - Success / warning / danger / info = meaning only: `soft` behind, `text` on top of it, `main` for icons and fills.
 */
export const colors = {
  navy: '#262755',
  navyDark: '#1B1C3D',
  navyLight: '#3D3F7D',
  navySoft: '#EEEEF7',
  yellow: '#FDD53D',
  yellowDark: '#EDC122',
  yellowSoft: '#FFF8DC',

  app: '#F7F8FC',
  surface: '#FFFFFF',
  subtle: '#F1F2F8',
  hover: '#F5F6FB',

  text: '#20233A',
  textBody: '#4B4F66',
  textSecondary: '#74788A',
  textMuted: '#9A9EAF',

  border: '#E7E9F0',
  borderSubtle: '#F0F1F6',
  borderStrong: '#D3D6E2',

  success: { main: '#16A36A', text: '#0E7A4E', soft: '#E6F6EE', border: '#BFE6D3' },
  warning: { main: '#E99A23', text: '#97590A', soft: '#FDF3E1', border: '#F5DBAE' },
  danger: { main: '#DC5252', text: '#B73A3A', soft: '#FCECEC', border: '#F3C9C9' },
  info: { main: '#4285DB', text: '#2A65B4', soft: '#E9F1FC', border: '#C5DAF6' },
};

export const fontFamily = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/** Type scale (rem at 16px): page title 24, section 18, card 16, body 14, supporting 13 / 12. */
export const fontSizes = {
  '2xs': '0.6875rem', // 11px: counters only
  xs: '0.75rem',      // 12px
  sm: '0.8125rem',    // 13px
  base: '0.875rem',   // 14px
  md: '0.9375rem',    // 15px
  lg: '1rem',         // 16px
  xl: '1.125rem',     // 18px
  '2xl': '1.25rem',   // 20px
  '3xl': '1.5rem',    // 24px
};

export const radii = { sm: 6, md: 8, lg: 12, pill: 999 };

export const shadows = {
  sm: '0 1px 2px rgba(32, 35, 58, 0.05)',
  md: '0 4px 12px rgba(32, 35, 58, 0.08)',
  lg: '0 12px 32px rgba(32, 35, 58, 0.14)',
  focus: '0 0 0 3px rgba(38, 39, 85, 0.14)',
};

/** Layout sizes shared by the shell (layouts/) and the sticky form header (FormViewToolbar). */
export const HEADER_HEIGHT = 64;
export const NAV_ROW_HEIGHT = 48; // the module's tabs under the top bar, below lg
export const SIDEBAR_EXPANDED_WIDTH = 256;
export const SIDEBAR_COLLAPSED_WIDTH = 72;
export const CONTROL_HEIGHT = 36;

export const cssVariables = {
  '--color-primary': colors.navy,
  '--color-primary-light': colors.navyLight,
  '--color-primary-dark': colors.navyDark,
  '--color-primary-soft': colors.navySoft,
  '--color-secondary': colors.yellow,
  '--color-secondary-hover': colors.yellowDark,
  '--color-secondary-soft': colors.yellowSoft,
  '--bg-app': colors.app,
  '--bg-card': colors.surface,
  '--bg-subtle': colors.subtle,
  '--bg-hover': colors.hover,
  '--text-primary': colors.text,
  '--text-body': colors.textBody,
  '--text-secondary': colors.textSecondary,
  '--text-muted': colors.textMuted,
  '--text-inverse': colors.surface,
  '--border-color': colors.border,
  '--border-subtle': colors.borderSubtle,
  '--border-strong': colors.borderStrong,
  ...Object.fromEntries(['success', 'warning', 'danger', 'info'].flatMap((tone) => [
    [`--${tone}`, colors[tone].main],
    [`--${tone}-text`, colors[tone].text],
    [`--${tone}-soft`, colors[tone].soft],
    [`--${tone}-border`, colors[tone].border],
  ])),
  ...Object.fromEntries(Object.entries(fontSizes).map(([name, size]) => [`--font-${name}`, size])),
  ...Object.fromEntries(Object.entries(radii).map(([name, size]) => [`--radius-${name}`, `${size}px`])),
  '--shadow-sm': shadows.sm,
  '--shadow-md': shadows.md,
  '--shadow-lg': shadows.lg,
  '--shadow-focus': shadows.focus,
  '--header-height': `${HEADER_HEIGHT}px`,
};
