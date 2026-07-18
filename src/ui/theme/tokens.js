export const AESTER_UI_TOKENS = {
  colors: {
    bg0: '#00051d',
    bg1: '#020936',
    bg2: '#081064',
    glass: 'rgba(5, 12, 48, 0.46)',
    glassStrong: 'rgba(8, 16, 64, 0.54)',
    border: 'rgba(155, 210, 255, 0.16)',
    borderStrong: 'rgba(142, 224, 255, 0.28)',
    cyan: '#22d7ff',
    blue: '#315eff',
    violet: '#b764ff',
    lavender: '#d9ddff',
    text: '#f4f8ff',
    muted: 'rgba(218, 229, 255, 0.68)',
    faint: 'rgba(218, 229, 255, 0.42)',
    online: '#31f5c7',
  },
  spacing: {
    sidebar: '176px',
    page: '28px',
    panel: '24px',
    gap: '18px',
  },
  radius: {
    card: '24px',
    compact: '18px',
    pill: '999px',
  },
  shadows: {
    card: '0 24px 70px rgba(0, 5, 24, 0.34), 0 0 30px rgba(34, 215, 255, 0.045)',
    glow: '0 0 28px rgba(34, 215, 255, 0.18), 0 0 76px rgba(183, 100, 255, 0.10)',
  },
  glass: {
    bg: 'rgba(5, 12, 48, 0.46)',
    bgStrong: 'rgba(8, 16, 64, 0.54)',
    border: 'rgba(155, 210, 255, 0.16)',
    highlight: 'rgba(255, 255, 255, 0.055)',
    blur: '22px',
  },
  zIndex: {
    background: '0',
    orb: '12',
    panel: '20',
    sidebar: '30',
    bottomBar: '34',
    drawerBackdrop: '58',
    drawer: '60',
    overlay: '100',
  },
  typography: {
    sans: '"Segoe UI", Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  },
  animation: {
    fast: '160ms',
    normal: '260ms',
    slow: '900ms',
  },
};

export const AESTER_LIGHT_UI_TOKENS = {
  colors: {
    bg0: '#eef7ff',
    bg1: '#f7fbff',
    bg2: '#ffffff',
    glass: 'rgba(255, 255, 255, 0.72)',
    glassStrong: 'rgba(255, 255, 255, 0.84)',
    border: 'rgba(65, 112, 180, 0.18)',
    borderStrong: 'rgba(41, 151, 220, 0.34)',
    cyan: '#00aeea',
    blue: '#2f6dff',
    violet: '#8e55ff',
    lavender: '#3a4370',
    text: '#102033',
    muted: 'rgba(42, 55, 84, 0.70)',
    faint: 'rgba(42, 55, 84, 0.46)',
    online: '#0fb894',
  },
  glass: {
    bg: 'rgba(255, 255, 255, 0.72)',
    bgStrong: 'rgba(255, 255, 255, 0.84)',
    border: 'rgba(65, 112, 180, 0.18)',
    highlight: 'rgba(255, 255, 255, 0.72)',
    blur: '20px',
  },
  shadows: {
    card: '0 24px 60px rgba(48, 86, 138, 0.16), 0 0 34px rgba(0, 174, 234, 0.08)',
    glow: '0 0 28px rgba(0, 174, 234, 0.20), 0 0 72px rgba(142, 85, 255, 0.12)',
  },
};

export const AESTER_THEME_MODE_STORAGE_KEY = 'aester-theme-mode';
export const AESTER_THEME_MODES = Object.freeze({
  DARK: 'dark',
  LIGHT: 'light',
});

export const GLASS = AESTER_UI_TOKENS.glass;
export const Z_INDEX = AESTER_UI_TOKENS.zIndex;

export function applyAesterTokens(root = document.documentElement) {
  const { colors, spacing, radius, shadows, typography, animation, glass, zIndex } = AESTER_UI_TOKENS;
  const variables = {
    '--color-bg': colors.bg0,
    '--color-bg-soft': colors.bg1,
    '--color-panel': colors.bg2,
    '--color-cyan': colors.cyan,
    '--color-blue': colors.blue,
    '--color-violet': colors.violet,
    '--color-lavender': colors.lavender,
    '--color-text': colors.text,
    '--color-text-muted': colors.muted,
    '--glass-bg': glass.bg,
    '--glass-bg-strong': glass.bgStrong,
    '--glass-border': glass.border,
    '--glass-highlight': glass.highlight,
    '--glass-blur': glass.blur,
    '--glass-shadow': shadows.card,
    '--radius-card': radius.card,
    '--radius-compact': radius.compact,
    '--radius-pill': radius.pill,
    '--spacing-md': spacing.gap,
    '--transition-fast': animation.fast,
    '--transition-smooth': animation.normal,
    '--z-background': zIndex.background,
    '--z-orb': zIndex.orb,
    '--z-panel': zIndex.panel,
    '--z-sidebar': zIndex.sidebar,
    '--z-bottom-bar': zIndex.bottomBar,
    '--z-drawer-backdrop': zIndex.drawerBackdrop,
    '--z-drawer': zIndex.drawer,
    '--z-overlay': zIndex.overlay,
    '--aester-bg-0': colors.bg0,
    '--aester-bg-1': colors.bg1,
    '--aester-bg-2': colors.bg2,
    '--aester-glass': colors.glass,
    '--aester-glass-strong': colors.glassStrong,
    '--aester-border': colors.border,
    '--aester-border-strong': colors.borderStrong,
    '--aester-cyan': colors.cyan,
    '--aester-blue': colors.blue,
    '--aester-violet': colors.violet,
    '--aester-lavender': colors.lavender,
    '--aester-text': colors.text,
    '--aester-muted': colors.muted,
    '--aester-faint': colors.faint,
    '--aester-online': colors.online,
    '--aester-sidebar-width': spacing.sidebar,
    '--aester-page-pad': spacing.page,
    '--aester-panel-pad': spacing.panel,
    '--aester-gap': spacing.gap,
    '--aester-radius-card': radius.card,
    '--aester-radius-compact': radius.compact,
    '--aester-radius-pill': radius.pill,
    '--aester-shadow-card': shadows.card,
    '--aester-shadow-glow': shadows.glow,
    '--aester-font-sans': typography.sans,
    '--aester-duration-fast': animation.fast,
    '--aester-duration-normal': animation.normal,
    '--aester-duration-slow': animation.slow,
  };

  Object.entries(variables).forEach(([name, value]) => {
    root.style.setProperty(name, value);
  });
}
