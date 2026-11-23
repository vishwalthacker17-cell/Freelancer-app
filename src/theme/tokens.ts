// Central design tokens. Neutral, functional starting values from the blueprint
// (section 7.2). Final visual design comes later (Prompt 26); do not scatter raw
// colours or sizes in screens, import from here.

export const colors = {
  canvas: '#F6F7FB',
  surface: '#FFFFFF',
  text: '#172033',
  textMuted: '#667085',
  border: '#E4E8EF',
  accent: '#3659E3',
  accentTint: '#EEF2FF',
  success: '#18794E',
  warning: '#A15C07',
  danger: '#B42318',
  onAccent: '#FFFFFF',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 20 } as const;

export const fontSize = { caption: 13, body: 16, subtitle: 18, title: 24 } as const;

/** Minimum comfortable touch target (dp). */
export const touchTarget = 44;

/** Responsive breakpoints (px): phone < 768, tablet 768-1023, desktop >= 1024. */
export const breakpoints = { tablet: 768, desktop: 1024 } as const;

/** Readable content max width on large screens. */
export const contentMaxWidth = 960;
