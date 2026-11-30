// All Supabase Auth calls live here (screens never import the client).
//
// Roles are NOT chosen or stored by the client: `account_type` is passed only as
// a signup hint, and the database trigger accepts exactly `freelancer` or
// `company` (anything else, including `admin`, makes signup fail). The role that
// authorises the app is always read back from the user's own `profiles` row.
import type { AuthChangeEvent } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { classifyLinkError, type AuthLink, type LinkProblem } from './authLink';
import { normaliseEmail, type AccountType } from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';

/**
 * Where e-mail links bring the user back to. Environment-aware: on the web it is the CURRENT origin (the deployed
 * site in production, e.g. https://workola.vercel.app; http://localhost:8081 in development), on native the app's
 * deep-link scheme. Nothing is hard-coded. The URL must be in the project's Auth "Redirect URLs" allow-list
 * (Dashboard step, see docs/AUTH_EMAIL_SETUP.md); if it is not, Supabase silently falls back to the "Site URL"
 * (http://localhost:3000 by default), which is what sent production confirmation links to localhost.
 */
export function authRedirectUrl(path: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/${path}`;
  return Linking.createURL(path);
}

/** The e-mail confirmation callback route (app/auth/callback.tsx). */
export const AUTH_CALLBACK_PATH = 'auth/callback';

export async function signUp(input: {
  accountType: AccountType;
  displayName: string;
  email: string;
  password: string;
}): Promise<{ needsEmailVerification: boolean }> {
  try {
    const { data, error } = await getSupabase().auth.signUp({
      email: normaliseEmail(input.email),
      password: input.password,
      options: {
        data: { account_type: input.accountType, display_name: input.displayName.trim() },
        emailRedirectTo: authRedirectUrl(AUTH_CALLBACK_PATH),
      },
    });
    if (error) {
      // "Database error saving new user": the sign-up trigger could not create the profile, so no account exists.
      if ((error as { code?: string }).code === 'unexpected_failure') {
        throw new AppError('unknown', 'We could not finish creating your account. Please try again in a moment.', 'signup_failed');
      }
      throw error;
    }
    // With e-mail confirmation on, Supabase hides duplicates by returning a user
    // with no identities instead of an error.
    if (data.user?.identities && data.user.identities.length === 0) {
      throw new AppError(
        'conflict',
        'An account with this email already exists. Try logging in instead.',
        'user_already_exists',
        'email',
      );
    }
    return { needsEmailVerification: !data.session };
  } catch (e) {
    logSafe('auth.signUp', e);
    throw toAppError(e);
  }
}

export async function signIn(input: { email: string; password: string }): Promise<void> {
  try {
    const { error } = await getSupabase().auth.signInWithPassword({
      email: normaliseEmail(input.email),
      password: input.password,
    });
    if (error) throw error;
  } catch (e) {
    logSafe('auth.signIn', e);
    throw toAppError(e);
  }
}

/** The locally stored session's user (no network call), or null when signed out. */
export async function getSessionInfo(): Promise<{ userId: string; emailVerified: boolean } | null> {
  const { data } = await getSupabase().auth.getSession();
  const user = data.session?.user;
  return user ? { userId: user.id, emailVerified: Boolean(user.email_confirmed_at) } : null;
}

/** The signed-in user's e-mail (from the session, no network call). Keep in memory only. */
export async function getSessionEmail(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.email ?? null;
}

/** Clears the stored session on this device (secure storage / localStorage). */
export async function signOut(): Promise<void> {
  try {
    await getSupabase().auth.signOut({ scope: 'local' });
  } catch (e) {
    logSafe('auth.signOut', e); // local state is cleared by the caller regardless
  }
}

/**
 * Sends a reset link. The caller must show the same neutral confirmation
 * whether or not the address has an account (no account enumeration).
 */
export async function requestPasswordReset(email: string): Promise<void> {
  try {
    const { error } = await getSupabase().auth.resetPasswordForEmail(normaliseEmail(email), {
      redirectTo: authRedirectUrl('update-password'),
    });
    if (error) throw error;
  } catch (e) {
    logSafe('auth.requestPasswordReset', e);
    throw toAppError(e);
  }
}

/** Sets a new password for the recovery session opened from the e-mail link. */
export async function updatePassword(newPassword: string): Promise<void> {
  try {
    const { error } = await getSupabase().auth.updateUser({ password: newPassword });
    if (error) throw error;
  } catch (e) {
    logSafe('auth.updatePassword', e);
    throw toAppError(e);
  }
}

export async function resendVerificationEmail(email: string): Promise<void> {
  try {
    const { error } = await getSupabase().auth.resend({
      type: 'signup',
      email: normaliseEmail(email),
      options: { emailRedirectTo: authRedirectUrl(AUTH_CALLBACK_PATH) },
    });
    if (error) throw error;
  } catch (e) {
    logSafe('auth.resendVerification', e);
    throw toAppError(e);
  }
}

/**
 * Native deep links (e-mail verification / password reset use PKCE: `?code=`).
 * On web, supabase-js handles the URL itself (`detectSessionInUrl`).
 * Returns true if the URL carried an auth code that was exchanged.
 */
export async function completeAuthLink(url: string): Promise<boolean> {
  try {
    const code = /[?&]code=([A-Za-z0-9._~-]+)/.exec(url)?.[1];
    if (!code) return false;
    const { error } = await getSupabase().auth.exchangeCodeForSession(code);
    if (error) throw error;
    return true;
  } catch (e) {
    logSafe('auth.completeLink', e);
    return false;
  }
}

export type ConfirmResult = { ok: true; recovery: boolean } | { ok: false; problem: LinkProblem | 'network' | 'other_device' };

/**
 * Completes an e-mail confirmation link with the SAME client the app uses:
 *  - token hash (custom template): verifyOtp({ token_hash, type }); works on any device and is not used up by email
 *    scanners, because only this page's JavaScript redeems it;
 *  - PKCE code (default template): on the web supabase-js may already have exchanged it on load
 *    (detectSessionInUrl), so the current session is checked first; otherwise exchangeCodeForSession(code).
 * Confirming never creates an account: the user and their role already exist (the profile row was created at sign-up
 * by the database trigger from the sign-up metadata), and the role is read back from that row afterwards.
 */
export async function confirmFromLink(link: AuthLink): Promise<ConfirmResult> {
  const auth = getSupabase().auth;
  try {
    if (link.kind === 'token_hash') {
      const { error } = await auth.verifyOtp({ token_hash: link.tokenHash, type: link.type });
      if (error) return { ok: false, problem: classifyLinkError(error.code ?? null, error.name ?? null, error.message ?? null) };
      return { ok: true, recovery: link.type === 'recovery' };
    }
    if (link.kind === 'code') {
      const existing = await auth.getSession();
      if (existing.data.session) return { ok: true, recovery: false };
      const { error } = await auth.exchangeCodeForSession(link.code);
      if (error) {
        // The code verifier lives in the browser that signed up. Opened elsewhere, Supabase has still confirmed the
        // address (that happens before it redirects with a code), but this browser cannot be signed in.
        if (/verifier|flow_state|code_verifier/i.test(`${error.name} ${error.message} ${error.code ?? ''}`)) return { ok: false, problem: 'other_device' };
        return { ok: false, problem: classifyLinkError(error.code ?? null, error.name ?? null, error.message ?? null) };
      }
      return { ok: true, recovery: false };
    }
    return { ok: false, problem: 'invalid' };
  } catch (e) {
    logSafe('auth.confirmFromLink', e); // never the token: logSafe records the error kind only
    return { ok: false, problem: toAppError(e).kind === 'network' ? 'network' : 'unknown' };
  }
}

export type AuthEvent =
  | { type: 'no_session' }
  | { type: 'signed_out' }
  | { type: 'session'; event: AuthChangeEvent; userId: string; emailVerified: boolean }
  | { type: 'recovery'; userId: string; emailVerified: boolean };

/**
 * Subscribes to session changes (restore on start, sign-in, refresh, sign-out,
 * password recovery). Returns an unsubscribe function. The handler runs on a
 * later tick: supabase-js must never be awaited inside its own auth callback.
 */
export function subscribeToAuth(handler: (event: AuthEvent) => void): () => void {
  const { data } = getSupabase().auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'SIGNED_OUT') return handler({ type: 'signed_out' });
      if (!session) return event === 'INITIAL_SESSION' ? handler({ type: 'no_session' }) : undefined;
      const base = { userId: session.user.id, emailVerified: Boolean(session.user.email_confirmed_at) };
      if (event === 'PASSWORD_RECOVERY') return handler({ type: 'recovery', ...base });
      return handler({ type: 'session', event, ...base });
    }, 0);
  });
  return () => data.subscription.unsubscribe();
}
