// THE single Supabase client. Import `getSupabase()` from repositories only;
// screens and components must not import this module.
//
// Created lazily so a missing/invalid configuration surfaces as a clear,
// catchable ConfigError (rendered by <ConfigGate/>) rather than a crash at
// import time. Only the project URL and publishable key are used (see config.ts).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { readSupabaseConfig } from './config';
import type { Database } from './database.types';
import './polyfills';
import { authStorage } from './sessionStorage';

export class ConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super('Supabase is not configured.'); // never includes configuration values
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

export type AppSupabaseClient = SupabaseClient<Database>;

let client: AppSupabaseClient | null = null;

// Workola Demo Preview (src/features/demo/demoBackend.ts, only bundled when the demo flag is on or in development):
// while a preview role is active this returns an isolated client whose requests are answered inside the browser tab.
// It never replaces or touches the real client below, or any real session.
type DemoClientProvider = () => AppSupabaseClient | null;
let demoProvider: DemoClientProvider | null = null;
export function setDemoClientProvider(provider: DemoClientProvider): void {
  demoProvider = provider;
}

export function getSupabase(): AppSupabaseClient {
  const demo = demoProvider?.();
  if (demo) return demo;
  if (client) return client;

  const result = readSupabaseConfig();
  if (!result.ok) throw new ConfigError(result.problems);

  client = createClient<Database>(result.config.url, result.config.publishableKey, {
    auth: {
      storage: authStorage,
      persistSession: true,
      // PKCE for e-mail links (verification / password reset), the recommended flow for native apps.
      flowType: 'pkce',
      autoRefreshToken: true,
      // Web may receive tokens in the URL (e.g. password-reset / email links);
      // native has no URL hash to parse.
      detectSessionInUrl: Platform.OS === 'web',
    },
  });

  if (Platform.OS !== 'web') {
    // React Native has no page-visibility events: pause token refresh in the
    // background and resume when the app becomes active again.
    const auth = client.auth;
    AppState.addEventListener('change', (state) => {
      if (state === 'active') void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    });
    void auth.startAutoRefresh();
  }

  return client;
}
