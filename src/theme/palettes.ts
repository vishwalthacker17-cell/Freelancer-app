// Workola colour themes (Prompt 4). Seven palettes, each with a light and a designed dark variant. This file and
// tokens.ts are the only places raw colours live. Every palette is contrast-checked by `npm run test:lib`.
//
// What a theme changes: the primary (actions, links, focus, selected navigation), its pressed/tint shades, the
// secondary accent (the `indigo` slot), the navigation surface (`ink`), the canvas tint and the gradients.
// What it never changes: the semantic colours (success, warning, danger, info) and the decorative gold/coral/teal
// accents. Those depend only on light or dark mode, so status always looks the same.

export type ThemeId = 'violet' | 'ocean' | 'emerald' | 'sunset' | 'rose' | 'amber' | 'mono';
export type ResolvedMode = 'light' | 'dark';

export type Palette = {
  canvas: string; surface: string; surfaceMuted: string; overlay: string;
  text: string; textMuted: string; onAccent: string;
  border: string; borderStrong: string; borderSubtle: string;
  accent: string; accentPressed: string; accentTint: string; accentOnTint: string;
  success: string; successTint: string; warning: string; warningTint: string; danger: string; dangerTint: string; info: string; infoTint: string;
  ink: string; inkSoft: string; onInk: string; onInkMuted: string; accentOnInk: string;
  gold: string; goldTint: string; goldOnTint: string;
  coral: string; coralTint: string; coralOnTint: string;
  teal: string; tealTint: string; tealOnTint: string;
  indigo: string; indigoTint: string; indigoOnTint: string;
};
export type ColorKey = keyof Palette;
export type GradientSet = { brand: readonly [string, string]; hero: readonly [string, string]; electric: readonly [string, string]; sunrise: readonly [string, string]; ink: readonly [string, string] };

// ---- mode-only colours (identical in every theme) ------------------------------------------------------------------
const LIGHT_BASE = {
  surface: '#FFFFFF', overlay: 'rgba(25, 23, 44, 0.5)',
  text: '#19172C', textMuted: '#5C5873', onAccent: '#FFFFFF',
  border: '#E7E4F0', borderStrong: '#8A84A3', borderSubtle: '#EFEDF5', surfaceMuted: '#EFEDF6',
  success: '#18794E', successTint: '#E7F5EE', warning: '#8F5200', warningTint: '#FFF3DC', danger: '#B42318', dangerTint: '#FDEBE9', info: '#1D5FBF', infoTint: '#E7F0FC',
  onInk: '#FFFFFF',
  gold: '#F3B64A', goldTint: '#FFF4DD', goldOnTint: '#875400',
  coral: '#FF806B', coralTint: '#FFEDE9', coralOnTint: '#A93A27',
  teal: '#16B8A6', tealTint: '#E2F6F3', tealOnTint: '#0B6B60',
} as const;

const DARK_BASE = {
  canvas: '#100F18', surface: '#1A1926', surfaceMuted: '#252333', overlay: 'rgba(0, 0, 0, 0.62)',
  text: '#EEEDF6', textMuted: '#AEABC2', onAccent: '#14121F',
  border: '#33304A', borderStrong: '#77729A', borderSubtle: '#28263A',
  success: '#5BD49A', successTint: '#13301F', warning: '#F2B65A', warningTint: '#3A2A10', danger: '#F7877E', dangerTint: '#3D1A18', info: '#8DB7F8', infoTint: '#172640',
  onInk: '#FFFFFF',
  gold: '#F3B64A', goldTint: '#3A2D12', goldOnTint: '#F6CD7C',
  coral: '#FF8E7A', coralTint: '#3D201B', coralOnTint: '#FFB3A6',
  teal: '#2DD4BF', tealTint: '#0F302C', tealOnTint: '#74E6D6',
} as const;

// ---- theme-specific colours ----------------------------------------------------------------------------------------
type ThemeSeed = Pick<Palette, 'accent' | 'accentPressed' | 'accentTint' | 'accentOnTint' | 'ink' | 'inkSoft' | 'onInkMuted' | 'accentOnInk' | 'indigo' | 'indigoTint' | 'indigoOnTint'> & { canvas?: string; gradients: GradientSet };

const SUNRISE = ['#FF806B', '#F3B64A'] as const;

const LIGHT: Record<ThemeId, ThemeSeed> = {
  violet: {
    canvas: '#F6F5FB', accent: '#6246E8', accentPressed: '#402A9D', accentTint: '#EEEBFD', accentOnTint: '#4B32C9',
    ink: '#1A1340', inkSoft: '#2A2160', onInkMuted: '#B8B2D9', accentOnInk: '#B3A6FF',
    indigo: '#4F6BFF', indigoTint: '#E9EDFF', indigoOnTint: '#3247C2',
    gradients: { brand: ['#6246E8', '#402A9D'], hero: ['#2A1C6E', '#6246E8'], electric: ['#7B63FF', '#4F6BFF'], sunrise: SUNRISE, ink: ['#1A1340', '#241A57'] },
  },
  ocean: {
    canvas: '#F3F7FB', accent: '#0B63CE', accentPressed: '#084C9E', accentTint: '#E5F0FC', accentOnTint: '#0A4F9E',
    ink: '#0B1E3A', inkSoft: '#14315A', onInkMuted: '#A9C2E0', accentOnInk: '#8CC4FF',
    indigo: '#0E9AA7', indigoTint: '#DFF5F7', indigoOnTint: '#0A6770',
    gradients: { brand: ['#0B63CE', '#084C9E'], hero: ['#0B2A55', '#0B63CE'], electric: ['#3B8BFF', '#14B8C4'], sunrise: SUNRISE, ink: ['#0B1E3A', '#10294D'] },
  },
  emerald: {
    canvas: '#F3F8F5', accent: '#0F7B4F', accentPressed: '#0A5C3B', accentTint: '#E2F5EB', accentOnTint: '#0B6340',
    ink: '#0B2A1F', inkSoft: '#133D2D', onInkMuted: '#A8CDBC', accentOnInk: '#7FE0B4',
    indigo: '#0E9C8A', indigoTint: '#DDF5F0', indigoOnTint: '#0A675B',
    gradients: { brand: ['#0F7B4F', '#0A5C3B'], hero: ['#0B3A28', '#0F7B4F'], electric: ['#2BC48A', '#10A99A'], sunrise: SUNRISE, ink: ['#0B2A1F', '#0F3527'] },
  },
  sunset: {
    canvas: '#FBF6F3', accent: '#C2410C', accentPressed: '#9A3412', accentTint: '#FFEDE3', accentOnTint: '#9A3412',
    ink: '#2B1410', inkSoft: '#45221A', onInkMuted: '#E3C0B5', accentOnInk: '#FFB088',
    indigo: '#E0533F', indigoTint: '#FDEAE6', indigoOnTint: '#A3301F',
    gradients: { brand: ['#C2410C', '#9A3412'], hero: ['#4A1D10', '#C2410C'], electric: ['#FF8A4C', '#F2556F'], sunrise: SUNRISE, ink: ['#2B1410', '#381A13'] },
  },
  rose: {
    canvas: '#FBF5F8', accent: '#BE185D', accentPressed: '#9D174D', accentTint: '#FCE7F1', accentOnTint: '#9D174D',
    ink: '#2A0F1C', inkSoft: '#44192E', onInkMuted: '#E5BACD', accentOnInk: '#FF9EC6',
    indigo: '#D9467F', indigoTint: '#FCE8F0', indigoOnTint: '#A01B52',
    gradients: { brand: ['#BE185D', '#9D174D'], hero: ['#4A0F2B', '#BE185D'], electric: ['#F472B6', '#F0587A'], sunrise: SUNRISE, ink: ['#2A0F1C', '#371426'] },
  },
  amber: {
    canvas: '#FAF7F1', accent: '#9A5A06', accentPressed: '#734303', accentTint: '#FBF0DC', accentOnTint: '#734303',
    ink: '#2A2013', inkSoft: '#43341F', onInkMuted: '#DDCAA9', accentOnInk: '#F7C66B',
    indigo: '#C9840F', indigoTint: '#FBF1DE', indigoOnTint: '#7A4E05',
    gradients: { brand: ['#9A5A06', '#734303'], hero: ['#3D2A0E', '#9A5A06'], electric: ['#F3B64A', '#DB8A1C'], sunrise: SUNRISE, ink: ['#2A2013', '#352915'] },
  },
  mono: {
    canvas: '#F6F6F7', accent: '#1F1F23', accentPressed: '#000000', accentTint: '#ECECEE', accentOnTint: '#1F1F23',
    ink: '#111113', inkSoft: '#27272C', onInkMuted: '#B6B6BE', accentOnInk: '#E4E4E7',
    indigo: '#52525B', indigoTint: '#EFEFF1', indigoOnTint: '#3F3F46',
    gradients: { brand: ['#2E2E33', '#0A0A0B'], hero: ['#111113', '#45454D'], electric: ['#7A7A84', '#45454D'], sunrise: ['#A1A1AA', '#71717A'], ink: ['#111113', '#1A1A1D'] },
  },
};

// Dark variants: a lighter primary (with dark text on primary buttons) so links and buttons both read on dark surfaces.
const DARK: Record<ThemeId, ThemeSeed> = {
  violet: {
    accent: '#A08CFF', accentPressed: '#B9AAFF', accentTint: '#2B2652', accentOnTint: '#CFC5FF',
    ink: '#0C0A1A', inkSoft: '#211B45', onInkMuted: '#ADA6D4', accentOnInk: '#B3A6FF',
    indigo: '#7F95FF', indigoTint: '#1E2550', indigoOnTint: '#B4C1FF',
    gradients: { brand: ['#6246E8', '#402A9D'], hero: ['#1C1450', '#4A33B8'], electric: ['#7B63FF', '#4F6BFF'], sunrise: SUNRISE, ink: ['#0C0A1A', '#141030'] },
  },
  ocean: {
    accent: '#6AB0FF', accentPressed: '#8CC3FF', accentTint: '#132C4A', accentOnTint: '#A9D0FF',
    ink: '#07111F', inkSoft: '#122640', onInkMuted: '#A3BBD8', accentOnInk: '#8CC4FF',
    indigo: '#3CC8D4', indigoTint: '#0F2E33', indigoOnTint: '#86E3EB',
    gradients: { brand: ['#0B63CE', '#084C9E'], hero: ['#0A2140', '#0B55B0'], electric: ['#3B8BFF', '#14B8C4'], sunrise: SUNRISE, ink: ['#07111F', '#0B1A30'] },
  },
  emerald: {
    accent: '#4FD39A', accentPressed: '#73DFB0', accentTint: '#123526', accentOnTint: '#94EAC4',
    ink: '#06150F', inkSoft: '#11301F', onInkMuted: '#A3C8B6', accentOnInk: '#7FE0B4',
    indigo: '#3CCDBA', indigoTint: '#0E302B', indigoOnTint: '#86E6D8',
    gradients: { brand: ['#0F7B4F', '#0A5C3B'], hero: ['#0A2E20', '#0E6A45'], electric: ['#2BC48A', '#10A99A'], sunrise: SUNRISE, ink: ['#06150F', '#0A2018'] },
  },
  sunset: {
    accent: '#FF9A6B', accentPressed: '#FFB38F', accentTint: '#3D2116', accentOnTint: '#FFC2A6',
    ink: '#170A07', inkSoft: '#3A1C14', onInkMuted: '#DDBBAF', accentOnInk: '#FFB088',
    indigo: '#FF7A66', indigoTint: '#3D1D18', indigoOnTint: '#FFB2A6',
    gradients: { brand: ['#C2410C', '#9A3412'], hero: ['#3A170C', '#A8380B'], electric: ['#FF8A4C', '#F2556F'], sunrise: SUNRISE, ink: ['#170A07', '#22100B'] },
  },
  rose: {
    accent: '#FF7EB3', accentPressed: '#FF9EC6', accentTint: '#3D1628', accentOnTint: '#FFB3D2',
    ink: '#16070F', inkSoft: '#3A1528', onInkMuted: '#DDB4C6', accentOnInk: '#FF9EC6',
    indigo: '#F579A6', indigoTint: '#3B1626', indigoOnTint: '#FFB0CC',
    gradients: { brand: ['#BE185D', '#9D174D'], hero: ['#3A0C22', '#A3154F'], electric: ['#F472B6', '#F0587A'], sunrise: SUNRISE, ink: ['#16070F', '#220B17'] },
  },
  amber: {
    accent: '#F4BE5C', accentPressed: '#F8CF83', accentTint: '#382A12', accentOnTint: '#F8D594',
    ink: '#14100A', inkSoft: '#372B19', onInkMuted: '#D6C4A4', accentOnInk: '#F7C66B',
    indigo: '#E8A93A', indigoTint: '#382A10', indigoOnTint: '#F6D08A',
    gradients: { brand: ['#9A5A06', '#734303'], hero: ['#33230B', '#8A5106'], electric: ['#F3B64A', '#DB8A1C'], sunrise: SUNRISE, ink: ['#14100A', '#1E170E'] },
  },
  mono: {
    accent: '#E8E8EC', accentPressed: '#FFFFFF', accentTint: '#2C2C31', accentOnTint: '#E8E8EC',
    ink: '#09090B', inkSoft: '#26262B', onInkMuted: '#B4B4BC', accentOnInk: '#E4E4E7',
    indigo: '#A1A1AA', indigoTint: '#2A2A2F', indigoOnTint: '#D4D4D8',
    gradients: { brand: ['#3A3A40', '#18181B'], hero: ['#18181B', '#3F3F46'], electric: ['#7A7A84', '#45454D'], sunrise: ['#A1A1AA', '#71717A'], ink: ['#09090B', '#111113'] },
  },
};

export const THEMES: { id: ThemeId; name: string; description: string }[] = [
  { id: 'violet', name: 'Workola Violet', description: 'The Workola Beacon: violet with a golden beam.' },
  { id: 'ocean', name: 'Ocean Blue', description: 'Calm blue with teal accents.' },
  { id: 'emerald', name: 'Emerald', description: 'Fresh green with mint accents.' },
  { id: 'sunset', name: 'Sunset', description: 'Warm coral and orange.' },
  { id: 'rose', name: 'Rose', description: 'Pink and rose tones.' },
  { id: 'amber', name: 'Amber', description: 'Golden accents on warm neutrals.' },
  { id: 'mono', name: 'Monochrome', description: 'Black, white and grey.' },
];

export function paletteFor(theme: ThemeId, mode: ResolvedMode): Palette {
  if (mode === 'dark') {
    const { gradients: _g, canvas: _c, ...seed } = DARK[theme];
    return { ...DARK_BASE, ...seed };
  }
  const { gradients: _g, canvas, ...seed } = LIGHT[theme];
  return { ...LIGHT_BASE, canvas: canvas ?? '#F6F5FB', ...seed };
}

export function gradientsFor(theme: ThemeId, mode: ResolvedMode): GradientSet {
  return (mode === 'dark' ? DARK : LIGHT)[theme].gradients;
}

export const THEME_IDS = THEMES.map((t) => t.id);

// ---- Workola Beacon logo colours (theme-aware) --------------------------------------------------------------------
// The logo's geometry never changes; these roles recolour it from the SAME theme tokens. "light" = the mark sits on a
// light surface (light mode pages, top bar); "dark" = on a dark surface (the navigation sidebar, gradient headers,
// dark mode). The default (violet, light) is the approved Beacon: purple structure with a golden beam.
const BEAM: Record<ThemeId, string> = {
  violet: '#F6B73C', ocean: '#38D1E0', emerald: '#F3C94A', sunset: '#FFC15E', rose: '#FFB86B', amber: '#F7C66B', mono: '#B6B6BE',
};

export type BeaconSurface = 'light' | 'dark';
export type BeaconRoles = { roof: readonly [string, string]; lantern: readonly [string, string]; tower: readonly [string, string]; base: readonly [string, string]; beam: string; wordmark: string };

export function beaconColorsFor(theme: ThemeId, surface: BeaconSurface): BeaconRoles {
  const p = paletteFor(theme, 'light'); // the theme's own brand shades; contrast is picked per surface below
  const g = LIGHT[theme].gradients;
  if (surface === 'dark') {
    return { roof: [p.onInkMuted, p.accentOnInk], lantern: [p.indigo, p.accentOnInk], tower: [p.accentOnInk, p.indigo], base: [p.accentOnInk, p.indigo], beam: BEAM[theme], wordmark: '#FFFFFF' };
  }
  return { roof: [p.accentOnInk, p.accent], lantern: [p.indigo, g.electric[0]], tower: [g.electric[0], p.accentPressed], base: [p.accent, p.indigo], beam: BEAM[theme], wordmark: p.ink };
}

/** Single-colour versions (print, embossing, watermarks). */
export const BEACON_MONO = { white: '#FFFFFF', dark: '#1A1340' } as const;
