// The in-browser backend of the WORKOLA DEMO PREVIEW (only bundled when EXPO_PUBLIC_WORKOLA_DEMO_MODE=true or in
// development; see app/_layout.tsx).
//
// It runs the project's mock Supabase engine (scripts/dev/mock-engine.mjs) INSIDE the browser tab and seeds it with the
// same fictional story as `npm run demo:seed`. A separate Supabase client points at an unresolvable address
// (https://demo.workola.invalid) and its fetch is answered by that engine, so in preview mode:
//   - no request reaches the real Supabase project (any other address is refused here), so Row Level Security is never
//     involved, no real user's data can be read and nothing real is written;
//   - saving a job, applying, changing a status, hiring, uploading... work, but only on the in-memory copy in this tab,
//     and everything resets when the tab is reloaded;
//   - the fictional accounts get a random password per page load: no credential exists in this code.
// The real client and any real session stay untouched and come back when the preview is exited.
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { configureEngine, handle, type EngineRequest } from '../../../scripts/dev/mock-engine.mjs';
import { runDemoSeed } from '../../../scripts/dev/demo-seed-core.mjs';
import { demoState, type DemoRole } from './demoMode';
import { setDemoClientProvider, type AppSupabaseClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';

export const DEMO_ORIGIN = 'https://demo.workola.invalid'; // ".invalid" can never resolve: defence in depth

/** Deterministic ids (seeded PRNG), so the demo's records and URLs are identical after a reload. */
function seededUuid(seed: number): () => string {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(next() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function randomPassword(): string {
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Answers a request with the in-browser engine. Refuses anything that is not the demo address. */
async function engineFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== DEMO_ORIGIN) throw new TypeError('The demo preview does not make network requests.');
  // File previews and downloads use real URLs the browser would load directly; they are not available in the demo.
  if (url.pathname.startsWith('/storage/v1/object/sign/')) {
    return new Response(JSON.stringify({ statusCode: '400', error: 'DemoPreview', message: 'File previews are not available in the demo preview.' }), { status: 400, headers: { 'content-type': 'application/json' } });
  }
  const headers: Record<string, string> = {};
  new Headers(init.headers ?? (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined)).forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });
  const body = init.body == null ? new Uint8Array(0) : new Uint8Array(await new Response(init.body as BodyInit).arrayBuffer());
  const req: EngineRequest = { method: (init.method ?? 'GET').toUpperCase(), url: url.pathname + url.search, headers, body, destroy: () => undefined };
  return new Promise<Response>((resolve) => {
    let status = 200;
    const out: Record<string, string> = {};
    const res = {
      headersSent: false,
      setHeader: (k: string, v: string) => void (out[k.toLowerCase()] = v),
      writeHead: (s: number, h: Record<string, string> = {}) => {
        status = s;
        for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = v;
        res.headersSent = true;
      },
      end: (data?: string | Uint8Array) => {
        const empty = status === 204 || status === 304 || req.method === 'HEAD';
        resolve(new Response(empty ? null : ((data ?? '') as BodyInit), { status, headers: out }));
      },
    };
    handle(req, res).catch(() => resolve(new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } })));
  });
}

let ready: Promise<void> | null = null;
/** Starts the in-browser engine and seeds the fictional story once per page load. */
export function ensureDemoReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      configureEngine({ base: DEMO_ORIGIN, demoPassword: randomPassword(), uuid: seededUuid(20261130), ttl: 12 * 3600 });
      await runDemoSeed({ base: DEMO_ORIGIN, fetchImpl: engineFetch as typeof fetch, uuid: seededUuid(77) });
    })();
  }
  return ready;
}

const demoFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  await ensureDemoReady();
  return engineFetch(input, init);
};

// The demo session lives in this tab only (so a reload keeps the preview), under its own key, apart from the real session.
const tabStorage = {
  getItem: (k: string) => (Platform.OS === 'web' ? safe(() => window.sessionStorage.getItem(k)) : null),
  setItem: (k: string, v: string) => void (Platform.OS === 'web' && safe(() => window.sessionStorage.setItem(k, v))),
  removeItem: (k: string) => void (Platform.OS === 'web' && safe(() => window.sessionStorage.removeItem(k))),
};
function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

let demoClient: AppSupabaseClient | null = null;
function getDemoClient(): AppSupabaseClient {
  if (!demoClient) {
    demoClient = createClient<Database>(DEMO_ORIGIN, 'sb_publishable_DEMO_PREVIEW', {
      auth: { storage: tabStorage, storageKey: 'workola-demo-preview', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: demoFetch as typeof fetch },
    });
  }
  return demoClient;
}

// While a preview role is active, every repository's getSupabase() call gets the demo client instead of the real one.
setDemoClientProvider(() => (demoState.get() ? getDemoClient() : null));

/** Switch the preview to a role: a session for that fictional demo account on the in-browser engine. */
export async function enterDemo(role: DemoRole): Promise<void> {
  await ensureDemoReady();
  const r = await engineFetch(`${DEMO_ORIGIN}/__admin/dev-session?role=${role}`);
  if (!r.ok) throw new Error('The demo data could not be prepared.');
  const s = (await r.json()) as { access_token: string; refresh_token: string };
  const wasActive = demoState.get() !== null;
  if (!wasActive) demoState.set(role); // route data through the demo client before the session changes
  const { error } = await getDemoClient().auth.setSession(s);
  if (error) throw error;
  if (wasActive) demoState.set(role);
}

/** Leave the preview: clear the demo session; the real application (and any real session) takes over again. */
export async function exitDemo(): Promise<void> {
  if (demoClient) await demoClient.auth.signOut({ scope: 'local' }).catch(() => undefined);
  demoState.set(null);
}
