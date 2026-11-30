// Supabase client configuration: pure, dependency-free validation.
// (Also imported by scripts/check-supabase-connection.ts, so keep it free of
// React Native imports and path aliases.)
//
// Only the project URL and the PUBLISHABLE key may be used in the client. This
// module refuses a secret/service-role key and never includes a configuration
// VALUE in any message it produces, so nothing sensitive can reach a screen or
// a log through it.

export type SupabaseConfig = { url: string; publishableKey: string };

export type ConfigResult =
  | { ok: true; config: SupabaseConfig }
  | { ok: false; problems: string[] };

const PLACEHOLDER_HINTS = ['your-project-ref', 'your-publishable-key', 'your_', '<', 'changeme', 'example.supabase'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2', '[::1]']);

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = atob(padded);
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** True if a key is, or looks like, a privileged (secret / service-role) key. */
export function isPrivilegedKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const payload = decodeJwtPayload(key);
  return payload?.role === 'service_role';
}

/** `abcdefghijklmnopqrst.supabase.co` -> `abcdefghijklmnopqrst`; local/custom hosts -> null. */
export function projectRefFromUrl(url: string): string | null {
  try {
    const host = new URL(url).hostname;
    const m = /^([a-z0-9]{10,}?)\.supabase\.(co|in|red)$/i.exec(host);
    return m?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

/** Legacy anon keys are JWTs carrying the project `ref`; new `sb_publishable_` keys carry none. */
export function projectRefFromLegacyKey(key: string): string | null {
  const ref = decodeJwtPayload(key)?.ref;
  return typeof ref === 'string' ? ref.toLowerCase() : null;
}

/** Shortened ref for diagnostics, e.g. `abc…st`. Never print a full URL or key. */
export function maskRef(ref: string): string {
  return ref.length <= 6 ? '***' : `${ref.slice(0, 3)}…${ref.slice(-2)}`;
}

export function validateSupabaseConfig(url: string | undefined, key: string | undefined): ConfigResult {
  const problems: string[] = [];
  const u = url?.trim();
  const k = key?.trim();

  if (!u) {
    problems.push('EXPO_PUBLIC_SUPABASE_URL is not set.');
  } else {
    if (PLACEHOLDER_HINTS.some((h) => u.toLowerCase().includes(h))) {
      problems.push('EXPO_PUBLIC_SUPABASE_URL still contains the placeholder from .env.example.');
    }
    try {
      const parsed = new URL(u);
      const local = LOCAL_HOSTS.has(parsed.hostname);
      if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
        problems.push('EXPO_PUBLIC_SUPABASE_URL must use https (http is only allowed for a local stack).');
      }
    } catch {
      problems.push('EXPO_PUBLIC_SUPABASE_URL is not a valid URL.');
    }
  }

  if (!k) {
    problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set.');
  } else {
    if (PLACEHOLDER_HINTS.some((h) => k.toLowerCase().includes(h))) {
      problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY still contains the placeholder from .env.example.');
    }
    if (isPrivilegedKey(k)) {
      problems.push(
        'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is a SECRET / service-role key. Remove it from the client environment and rotate it: secret keys must never be in an EXPO_PUBLIC_* variable.',
      );
    }
  }

  if (problems.length > 0 || !u || !k) return { ok: false, problems };

  // A legacy JWT key must belong to the same project as the URL.
  const urlRef = projectRefFromUrl(u);
  const keyRef = projectRefFromLegacyKey(k);
  if (urlRef && keyRef && urlRef !== keyRef) {
    return { ok: false, problems: ['The Supabase URL and the publishable key belong to different projects.'] };
  }
  return { ok: true, config: { url: u.replace(/\/+$/, ''), publishableKey: k } };
}

/**
 * Reads the client configuration. The `process.env.EXPO_PUBLIC_*` references
 * must stay literal: Expo inlines them at build time, dynamic lookups would
 * silently return undefined in a built app. Changing .env* requires restarting
 * the dev server.
 */
export function readSupabaseConfig(): ConfigResult {
  return validateSupabaseConfig(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
