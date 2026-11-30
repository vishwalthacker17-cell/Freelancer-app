// Reads an e-mail confirmation / auth link that brought the user back to the app (pure; tested in Node).
//
// Supabase can return to /auth/callback in three shapes:
//   - PKCE (the default "Confirm signup" template with this app's flowType 'pkce'):   ?code=...
//   - token hash (the recommended custom template, see docs/AUTH_EMAIL_SETUP.md):     ?token_hash=...&type=email
//   - an error (link expired, already used, or not allowed):  ?error=...&error_code=...  or the same in the #hash
// Only the parts needed are kept in memory; the caller removes them from the address bar and never logs them.

export type EmailOtpLinkType = 'email' | 'signup' | 'recovery' | 'invite' | 'magiclink' | 'email_change';
export type AuthLink =
  | { kind: 'code'; code: string }
  | { kind: 'token_hash'; tokenHash: string; type: EmailOtpLinkType }
  | { kind: 'error'; reason: LinkProblem }
  | { kind: 'none' };
export type LinkProblem = 'expired_or_used' | 'invalid' | 'denied' | 'unknown';

const OTP_TYPES: EmailOtpLinkType[] = ['email', 'signup', 'recovery', 'invite', 'magiclink', 'email_change'];

/** Parses query and hash parameters of the callback URL. */
export function parseAuthLink(href: string): AuthLink {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: 'none' };
  }
  const p = new URLSearchParams(url.search);
  const h = new URLSearchParams(url.hash.replace(/^#/, ''));
  const get = (k: string) => p.get(k) ?? h.get(k);
  const errorCode = get('error_code');
  const error = get('error');
  if (errorCode || error) return { kind: 'error', reason: classifyLinkError(errorCode, error, get('error_description')) };
  const tokenHash = get('token_hash');
  if (tokenHash) {
    const t = get('type') ?? 'email';
    return { kind: 'token_hash', tokenHash, type: (OTP_TYPES as string[]).includes(t) ? (t as EmailOtpLinkType) : 'email' };
  }
  const code = get('code');
  if (code && /^[A-Za-z0-9._~-]{6,512}$/.test(code)) return { kind: 'code', code };
  return { kind: 'none' };
}

/**
 * Supabase reports an expired AND an already-used e-mail link with the same code (otp_expired), so they cannot be told
 * apart; both need a new link.
 */
export function classifyLinkError(errorCode: string | null, error: string | null, description: string | null): LinkProblem {
  const text = `${errorCode ?? ''} ${error ?? ''} ${description ?? ''}`.toLowerCase();
  if (/otp_expired|expired|already been used|already used|consumed/.test(text)) return 'expired_or_used';
  if (/invalid|not found|bad_code|flow_state|validation/.test(text)) return 'invalid';
  if (/access_denied|unauthorized|not allowed/.test(text)) return 'denied';
  return 'unknown';
}

/** User-facing copy for each problem (never includes link contents). */
export const LINK_PROBLEM_TEXT: Record<LinkProblem | 'network' | 'other_device', { title: string; body: string }> = {
  expired_or_used: { title: 'This confirmation link has expired or was already used', body: 'Each link works once and only for a limited time. Some email security scanners open links automatically, which can use them up. Request a new link below and open it straight away.' },
  invalid: { title: 'This confirmation link is not valid', body: 'The link may be incomplete (for example, broken across lines). Request a new link below.' },
  denied: { title: 'We could not confirm your email', body: 'The link was refused. Request a new link below, or log in if you already confirmed your email.' },
  unknown: { title: 'We could not confirm your email', body: 'Something went wrong with the link. Request a new one below.' },
  network: { title: 'Connection problem', body: 'We could not reach Workola. Check your connection and try again.' },
  other_device: { title: 'Your email is confirmed', body: 'You opened the link on a different device or browser from the one you signed up on, so we could not sign you in here. Log in with your email and password to continue.' },
};

/** "asha.rao@example.com" -> "as•••@example.com" (for display only). */
export function maskEmail(email: string): string {
  const [user = '', domain = ''] = email.split('@');
  if (!domain) return email ? `${email.slice(0, 2)}•••` : '';
  return `${user.slice(0, Math.min(2, Math.max(1, user.length - 1)))}•••@${domain}`;
}
