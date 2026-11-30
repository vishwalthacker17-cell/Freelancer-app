// Central design tokens: the ONLY place raw colours, sizes, radii and type live. Screens and components import
// from here; nothing else defines a hex value. Documented in docs/DESIGN_SYSTEM.md. Contrast of every text and
// control pair below is checked by `npm run test:lib` (see the "design tokens" tests), so a palette edit that
// breaks readability fails the build.
//
// Workola (Prompt 3): violet primary on a soft violet canvas, dark-indigo navigation, white cards; coral, teal, gold
// and electric indigo as selective accents. Earlier direction kept for reference: "ink and cobalt on warm paper". Light-first. A quiet neutral base, deep ink type and ONE confident
// brand accent (cobalt) that points at the next meaningful action, the selected navigation item, active filters
// and real progress. Semantic colours (success, warning, danger) are reserved for status and always come with
// text or a glyph. Freelancer and Company share the same system; role names and navigation differ, not the look.
//
// Redesign Phase 1 adds a small COMPLEMENTARY palette for identity, never for status:
//  - ink: a deep navy surface for premium brand moments (brand mark, hero panels, sidebar accents);
//  - saffron: warm highlight for "featured / recommended / new" emphasis (sparingly: one per view);
//  - teal: the project and progress identity (workroom, delivery, completed counts);
//  - violet: the company identity accent (company avatars, company-side highlights).
// Cobalt stays the only colour for primary actions, links, focus and selection.

import { paletteFor, type ColorKey, type Palette } from './palettes.ts';

/**
 * The default palette (Workola Violet, light) as raw values. Native builds and tests use these directly.
 * The seven themes and their dark variants live in palettes.ts.
 */
export const baseColors: Palette = paletteFor('violet', 'light');

// Prompt 4: on the web every colour token is a CSS custom property (`var(--fh-accent, #6246E8)`), so the Theme Studio
// can switch theme and light/dark mode for the whole app at once, without a reload (src/theme/appearance.ts writes the
// variables). React Native Web passes `var(...)` colours through unchanged. Native builds keep the default palette.
const onWeb = typeof document !== 'undefined';
export const cssVar = (k: ColorKey): string => `--fh-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
export const colors: Readonly<Palette> = onWeb
  ? (Object.fromEntries((Object.keys(baseColors) as ColorKey[]).map((k) => [k, `var(${cssVar(k)}, ${baseColors[k]})`])) as Palette)
  : baseColors;

/** Gradient stops (start, end). Used through GradientSurface / the logo; text on them must meet contrast. */
export const gradients = {
  brand: ['#6246E8', '#402A9D'], // primary brand: violet to deep violet (white text 5.9:1 or better)
  hero: ['#2A1C6E', '#6246E8'], // auth and dashboard hero panels
  electric: ['#7B63FF', '#4F6BFF'], // the mark on dark backgrounds; decorative only
  sunrise: ['#FF806B', '#F3B64A'], // small decorative accents only (no text on it)
  ink: ['#1A1340', '#241A57'], // sidebar depth
} as const;

/** 4px base rhythm. Commonly 8 / 12 / 16 / 24 / 32. */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Restrained radius scale: controls 8, cards 12, sheets/large containers 16-20, pills full. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

/**
 * Type scale (system font stack: SF/Segoe UI/Roboto: no font download, no layout shift). `size` and `line` in px.
 * `fontSize` below is the backward-compatible subset used across existing screens.
 */
export const type = {
  display: { size: 32, line: 40, weight: '700' as const },
  title: { size: 24, line: 32, weight: '700' as const },
  titleDesktop: { size: 28, line: 36, weight: '700' as const },
  heading: { size: 20, line: 28, weight: '700' as const },
  subtitle: { size: 18, line: 26, weight: '700' as const },
  body: { size: 16, line: 24, weight: '400' as const },
  bodyStrong: { size: 16, line: 24, weight: '600' as const },
  label: { size: 14, line: 20, weight: '600' as const },
  caption: { size: 13, line: 18, weight: '400' as const },
  overline: { size: 12, line: 16, weight: '700' as const },
} as const;

export const fontSize = { caption: 13, body: 16, subtitle: 18, title: 24, heading: 20, label: 14, display: 32 } as const;

export const lineHeight = { caption: 18, body: 24, subtitle: 26, title: 32, heading: 28, label: 20, display: 40 } as const;

/** Minimum comfortable touch target (dp). */
export const touchTarget = 44;

/** Responsive breakpoints (px): phone < 768, tablet 768-1023, desktop >= 1024. */
export const breakpoints = { tablet: 768, desktop: 1024 } as const;

/** Page gutters by breakpoint. */
export const gutter = { phone: 16, tablet: 24, desktop: 32 } as const;

/**
 * Content widths. `contentMaxWidth` is the default page width on large screens. Phase 1: `wide` (1360) is for
 * dashboards, list + detail and grid layouts that use desktop space; `reading`/`form`/`narrow` keep long text and forms
 * at a readable measure inside those layouts.
 */
export const contentMaxWidth = 1120;
export const widths = { narrow: 480, form: 640, reading: 760, page: contentMaxWidth, wide: 1360, full: 1680 } as const;

/** Columns of the side panel in split layouts (desktop): a filter rail or a sticky decision/summary panel. */
export const panel = { aside: 340, rail: 280 } as const;

/** Control heights. `md` is the default touch size (44); `sm` (36) is for dense desktop toolbars and table rows only. */
export const controlHeight = { sm: 36, md: 44 } as const;

/** Shell dimensions. */
export const shell = { sidebar: 248, rail: 96, topBar: 56, subSidebar: 208 } as const;

export const iconSize = { xs: 14, sm: 16, md: 20, lg: 24, xl: 32 } as const;

/** Subtle elevation, only where it separates a layer (cards rest on a border; sheets and menus lift). */
export const shadow = {
  card: { shadowColor: '#2A1C6E', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  raised: { shadowColor: '#2A1C6E', shadowOpacity: 0.18, shadowRadius: 28, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  /** Hover lift for pressable cards on pointer devices. */
  hover: { shadowColor: '#2A1C6E', shadowOpacity: 0.13, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  /** Coloured glow under primary brand elements (active nav, hero CTA). */
  glow: { shadowColor: '#2A1C6E', shadowOpacity: 0.32, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
} as const;

/** Keyboard focus indicator (web). Two-pixel accent ring with an offset so it never touches the control. */
export const focusRing = { width: 2, offset: 2, color: colors.accent } as const;

/** Motion: short, only to explain a change. Disabled under prefers-reduced-motion (see webGlobals.ts). */
export const motion = { fast: 150, base: 200, slow: 250 } as const;
