// DEV PREVIEW switcher: the ONE central development-only setting.
//
// What it is: a developer convenience that switches between the two EXISTING, seeded, fictional demo accounts
// (freelancer "Asha Rao (Demo)" and company "Northwind Demo Studio") on the LOCAL MOCK backend only. It signs in as
// that demo account the normal way (a regular session from the mock), so every permission comes from that demo
// account's own server-side role and Row Level Security. It never changes any user's role or profile, never
// impersonates a real user, holds no credentials, and is not an admin role.
//
// Why it cannot reach production:
//   1. app/_layout.tsx only `require`s the bar inside `if (__DEV__)`; production bundles have __DEV__ === false, so
//      Metro drops the module (verified by searching the exported web bundle for "DEV PREVIEW").
//   2. It also needs EXPO_PUBLIC_DEV_PREVIEW=true in .env.local (off by default; not in production config).
//   3. It only runs when the Supabase URL is the local mock (localhost / 127.0.0.1). The /__admin/dev-session route
//      exists only in scripts/dev/mock-supabase.mjs; hosted Supabase has no such route.
//
// To remove the feature: delete src/dev/, the `if (__DEV__)` block in app/_layout.tsx and the /__admin/dev-session
// case in the mock.

export type PreviewRole = 'freelancer' | 'company';

function isLocalMock(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname;
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
  } catch {
    return false;
  }
}

/** True only in a development build, with the flag on, against the local mock. */
export function devPreviewEnabled(): boolean {
  return __DEV__ && process.env.EXPO_PUBLIC_DEV_PREVIEW === 'true' && isLocalMock(process.env.EXPO_PUBLIC_SUPABASE_URL);
}

export type DemoSession = { access_token: string; refresh_token: string };

// The session that was active before the first switch, so Exit Preview can return to it. Memory only: never written
// to storage, never logged, gone on reload. undefined = not previewing; null = was signed out.
let original: DemoSession | null | undefined;
export const isPreviewing = (): boolean => original !== undefined;
export function rememberOriginal(s: DemoSession | null): void {
  if (original === undefined) original = s;
}
export function takeOriginal(): DemoSession | null {
  const s = original ?? null;
  original = undefined;
  return s;
}

/** Asks the LOCAL MOCK for a normal session of the seeded demo account for `role`. No credentials are sent or stored. */
export async function fetchDemoSession(role: PreviewRole): Promise<DemoSession> {
  if (!devPreviewEnabled()) throw new Error('Dev preview is not available.');
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
  const res = await fetch(`${base}/__admin/dev-session?role=${role}`);
  if (!res.ok) throw new Error(res.status === 404 ? 'Demo accounts are not seeded. Run npm run demo:seed.' : 'The local mock did not answer.');
  const body = (await res.json()) as Partial<DemoSession>;
  if (typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string') throw new Error('Unexpected response from the local mock.');
  return { access_token: body.access_token, refresh_token: body.refresh_token };
}
