// WORKOLA DEMO PREVIEW: the one switch and the small shared state (always bundled; tiny).
//
// EXPO_PUBLIC_WORKOLA_DEMO_MODE=true shows the floating Demo Preview panel and lets anyone open the Freelancer and
// Company experiences WITHOUT logging in. It is a presentation feature, not a security boundary: the preview runs on
// an isolated, in-browser copy of the fictional demo data (src/features/demo/demoBackend.ts). While it is active the
// app never talks to the real Supabase project, so it cannot read real users' data or write anything real, and no
// real account's role or session is touched. When the flag is not "true" the panel, the in-browser engine and its
// fixtures are left out of the build entirely.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

export const DEMO_MODE_ENABLED = process.env.EXPO_PUBLIC_WORKOLA_DEMO_MODE === 'true';

export type DemoRole = 'freelancer' | 'company';
const KEY = 'workola.demo.role'; // this browser tab only (sessionStorage): survives refresh, ends with the tab

const web = Platform.OS === 'web' && typeof window !== 'undefined';
function load(): DemoRole | null {
  if (!DEMO_MODE_ENABLED || !web) return null;
  try {
    const v = window.sessionStorage.getItem(KEY);
    return v === 'freelancer' || v === 'company' ? v : null;
  } catch {
    return null;
  }
}

let role: DemoRole | null = load();
const listeners = new Set<() => void>();

export const demoState = {
  get: (): DemoRole | null => role,
  set(next: DemoRole | null) {
    role = DEMO_MODE_ENABLED ? next : null;
    if (web) {
      try {
        if (role) window.sessionStorage.setItem(KEY, role);
        else window.sessionStorage.removeItem(KEY);
      } catch {
        // storage blocked: the preview still works until reload
      }
    }
    for (const l of listeners) l();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

/** The active preview role, or null when the real application is in use. */
export function useDemoRole(): DemoRole | null {
  return useSyncExternalStore(demoState.subscribe, demoState.get, demoState.get);
}

// Where the panel should navigate once the account state reflects a switch (survives the account-state remount).
let pending: DemoRole | 'exit' | null = null;
export const pendingNavigation = {
  get: () => pending,
  set: (v: DemoRole | 'exit' | null) => {
    pending = v;
  },
};
