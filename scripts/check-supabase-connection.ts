// Safe connection check. Run:  npm run check:supabase
//
// Confirms that the configured Supabase project is reachable and that its
// Data API is locked down for anonymous callers, WITHOUT reading any data and
// WITHOUT signing in. It uses only the project URL + PUBLISHABLE key.
//
// It never prints the URL, the key, or any response body: only a masked project
// reference, HTTP status codes, and known error codes.
//
// Optional (script-only, NOT an EXPO_PUBLIC variable):
//   SUPABASE_EXPECTED_PROJECT_REF   the project reference the backend owner confirmed in the Dashboard.
//
// Exit codes: 0 reachable (and reference confirmed or explicitly unconfirmed),
//             2 invalid/missing configuration, 3 project reference MISMATCH,
//             4 unreachable.
import { maskRef, projectRefFromLegacyKey, projectRefFromUrl, validateSupabaseConfig } from '../src/lib/supabase/config.ts';

const TIMEOUT_MS = 8000;

function line(label: string, value: string): void {
  console.log(`${label.padEnd(26)} ${value}`);
}

async function probe(url: string, key: string, path: string): Promise<{ status: number; code: string | null }> {
  const res = await fetch(`${url}${path}`, {
    headers: { apikey: key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let code: string | null = null;
  try {
    const body: unknown = await res.json();
    if (typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string') {
      code = body.code;
    }
  } catch {
    // non-JSON or empty body: ignore (never printed anyway)
  }
  return { status: res.status, code };
}

async function main(): Promise<number> {
  console.log('Supabase connection check (no data is read, nothing is printed from responses)\n');

  const result = validateSupabaseConfig(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  if (!result.ok) {
    line('configuration', 'INVALID');
    result.problems.forEach((p) => console.log(`  - ${p}`));
    console.log('\nCreate .env.local from .env.example (it is git-ignored) and re-run.');
    return 2;
  }
  const { url, publishableKey } = result.config;
  line('configuration', 'present, publishable key accepted');

  // ---- Project identity: never guess from the display name -----------------------------
  const urlRef = projectRefFromUrl(url);
  const keyRef = projectRefFromLegacyKey(publishableKey);
  const hostKind = urlRef ? 'hosted supabase.co' : 'local / custom host';
  line('target', `${hostKind}${urlRef ? `, project ref ${maskRef(urlRef)}` : ''}`);
  if (keyRef) line('key project ref', keyRef === urlRef ? 'matches the URL' : 'DOES NOT MATCH the URL');

  const expected = process.env.SUPABASE_EXPECTED_PROJECT_REF?.trim().toLowerCase();
  let refStatus = 'UNCONFIRMED';
  if (!expected) {
    line('expected project', 'NOT SET - the backend owner must confirm the project reference in the Dashboard');
    line('', 'then set SUPABASE_EXPECTED_PROJECT_REF in .env.local to enable this check');
  } else if (!urlRef) {
    line('expected project', 'cannot compare: the URL is not a *.supabase.co host');
  } else if (expected === urlRef) {
    refStatus = 'CONFIRMED';
    line('expected project', 'MATCH');
  } else {
    line('expected project', `MISMATCH (configured ${maskRef(urlRef)}, expected ${maskRef(expected)})`);
    console.log('\nStop: this app is pointed at a different project than the one the backend owner confirmed.');
    return 3;
  }

  // ---- Reachability: Auth service health (no data) --------------------------------------
  try {
    const health = await probe(url, publishableKey, '/auth/v1/health');
    line('auth service', health.status === 200 ? 'reachable (HTTP 200)' : `HTTP ${health.status}`);
    if (health.status !== 200) {
      console.log('\nThe project answered but not as a healthy Supabase Auth service. Check the URL and key.');
      return 4;
    }

    // ---- Data API posture: an anonymous caller must NOT be able to read tables -------------
    // `limit=0` + `select=id` can never return rows; we only look at the status/code.
    const rest = await probe(url, publishableKey, '/rest/v1/job_feed?select=id&limit=0');
    if (rest.status === 404 || rest.code === 'PGRST205' || rest.code === '42P01') {
      line('database schema', 'NOT APPLIED (job_feed not found). Migrations have not been applied to this project.');
    } else if (rest.status === 401 || rest.status === 403 || rest.code === '42501') {
      line('database schema', 'applied; anonymous access is correctly refused');
    } else if (rest.status === 200) {
      line('database schema', 'WARNING: anonymous callers can query job_feed. Review grants/RLS before use.');
    } else {
      line('database schema', `HTTP ${rest.status}${rest.code ? ` (${rest.code})` : ''}`);
    }
  } catch (e) {
    const name = e instanceof Error ? e.name : 'Error';
    line('network', `UNREACHABLE (${name === 'TimeoutError' ? 'timed out' : 'connection failed'})`);
    return 4;
  }

  console.log(
    refStatus === 'CONFIRMED'
      ? '\nOK: reachable and the project reference matches the confirmed one.'
      : '\nReachable, but the project identity is UNCONFIRMED. Do not apply migrations or seed data until the backend owner confirms the reference.',
  );
  return 0;
}

main().then(
  (code) => process.exit(code),
  () => {
    console.error('Unexpected error (details withheld to avoid printing configuration).');
    process.exit(1);
  },
);
