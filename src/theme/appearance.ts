// Appearance preferences (Prompt 4): colour theme, light/dark/system mode, desktop layout preset, density and content
// width. One small external store; the Theme Studio edits a DRAFT that is shown live and only saved on Apply.
//
// Persistence: these are display preferences, not account data. They are saved on THIS DEVICE (browser localStorage
// on the web) under one key, so they survive navigation, refresh and logging out and back in, and they do not change
// when the developer preview switches between the demo freelancer and company. They are not synchronised across
// devices and no database change was made. Nothing personal is stored: only the five choices below.
// Native (iOS/Android) builds keep the default look for now; see docs/DESIGN_SYSTEM.md.
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';

import { THEME_IDS, gradientsFor, paletteFor, type GradientSet, type Palette, type ResolvedMode, type ThemeId } from './palettes';
import { cssVar } from './tokens';

export type Mode = 'light' | 'dark' | 'system';
export type LayoutPreset = 'classic' | 'compact' | 'top' | 'workspace';
export type Density = 'comfortable' | 'compact';
export type ContentWidth = 'standard' | 'wide';
export type Appearance = { theme: ThemeId; mode: Mode; layout: LayoutPreset; density: Density; width: ContentWidth };

export const DEFAULT_APPEARANCE: Appearance = { theme: 'violet', mode: 'light', layout: 'classic', density: 'comfortable', width: 'standard' };
const KEY = 'fablehire.appearance.v1';

const MODES: Mode[] = ['light', 'dark', 'system'];
const LAYOUTS: LayoutPreset[] = ['classic', 'compact', 'top', 'workspace'];
const DENSITIES: Density[] = ['comfortable', 'compact'];
const WIDTHS: ContentWidth[] = ['standard', 'wide'];

/** Accepts only known values; anything else (old versions, edits) falls back to the default for that field. */
export function parseAppearance(raw: unknown): Appearance {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
  return {
    theme: pick(o.theme, THEME_IDS, DEFAULT_APPEARANCE.theme),
    mode: pick(o.mode, MODES, DEFAULT_APPEARANCE.mode),
    layout: pick(o.layout, LAYOUTS, DEFAULT_APPEARANCE.layout),
    density: pick(o.density, DENSITIES, DEFAULT_APPEARANCE.density),
    width: pick(o.width, WIDTHS, DEFAULT_APPEARANCE.width),
  };
}

const web = Platform.OS === 'web' && typeof window !== 'undefined';

function load(): Appearance {
  if (!web) return DEFAULT_APPEARANCE;
  try {
    const v = window.localStorage.getItem(KEY);
    return v ? parseAppearance(JSON.parse(v)) : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function persist(a: Appearance): void {
  if (!web) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    // storage blocked (private mode): the choice still applies for this session
  }
}

function systemDark(): boolean {
  return web && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const resolveMode = (m: Mode): ResolvedMode => (m === 'system' ? (systemDark() ? 'dark' : 'light') : m);

type State = { saved: Appearance; draft: Appearance | null; systemDark: boolean };
let state: State = { saved: load(), draft: null, systemDark: systemDark() };
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

let themingTimer: ReturnType<typeof setTimeout> | null = null;

/** Writes the effective palette to CSS variables on <html>. A short-lived class animates the colour change. */
function applyToDocument(a: Appearance, animate: boolean): void {
  if (!web || typeof document === 'undefined') return;
  const mode = resolveMode(a.mode);
  const p = paletteFor(a.theme, mode);
  const root = document.documentElement;
  if (animate) {
    root.classList.add('fh-theming');
    if (themingTimer) clearTimeout(themingTimer);
    themingTimer = setTimeout(() => root.classList.remove('fh-theming'), 320);
  }
  for (const k of Object.keys(p) as (keyof Palette)[]) root.style.setProperty(cssVar(k), p[k]);
  root.style.colorScheme = mode;
  root.dataset.fhTheme = a.theme;
  root.dataset.fhMode = mode;
  root.dataset.fhLayout = a.layout;
  root.dataset.fhDensity = a.density;
  if (document.body) document.body.style.backgroundColor = p.canvas;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', p.accent);
}

const effective = (): Appearance => state.draft ?? state.saved;

function set(next: Partial<State>, animate = true): void {
  state = { ...state, ...next };
  applyToDocument(effective(), animate);
  emit();
}

let installed = false;
/** Called once from the root layout: applies the saved appearance and follows the OS setting for "System". */
export function installAppearance(): void {
  if (installed) return;
  installed = true;
  applyToDocument(effective(), false);
  if (web && typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => set({ systemDark: e.matches }));
  }
}

export const appearanceStore = {
  get: () => state,
  /** Show a draft live (Theme Studio). `null` returns to the saved appearance. */
  preview(draft: Appearance | null) {
    set({ draft });
  },
  /** Save and apply (Apply). */
  save(a: Appearance) {
    persist(a);
    set({ saved: a, draft: null });
  },
  reset() {
    persist(DEFAULT_APPEARANCE);
    set({ saved: DEFAULT_APPEARANCE, draft: null });
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

/** The appearance currently on screen (the draft while previewing), with its resolved mode, palette and gradients. */
export function useAppearance(): { saved: Appearance; draft: Appearance | null; current: Appearance; mode: ResolvedMode; palette: Palette; gradients: GradientSet } {
  const s = useSyncExternalStore(appearanceStore.subscribe, appearanceStore.get, appearanceStore.get);
  const current = s.draft ?? s.saved;
  const mode = current.mode === 'system' ? (s.systemDark ? 'dark' : 'light') : current.mode;
  return { saved: s.saved, draft: s.draft, current, mode, palette: paletteFor(current.theme, mode), gradients: gradientsFor(current.theme, mode) };
}
