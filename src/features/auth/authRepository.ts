// All Supabase Auth calls live here (screens never import the client).
//
// Roles are NOT chosen or stored by the client: `account_type` is passed only as
// a signup hint, and the database trigger accepts exactly `freelancer` or
// `company` (anything else, including `admin`, makes signup fail). The role that
// authorises the app is always read back from the user's own `profiles` row.
import type { AuthChangeEvent } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { normaliseEmail, type AccountType } from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';

/**
 * Where e-mail links bring the user back to. The URL must be in the project's
 * Auth redirect allow-list (a manual Dashboard step, see the README).
 */
export function authRedirectUrl(path: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/${path}`;
  return Linking.createURL(path);
}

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
        emailRedirectTo: authRedirectUrl('login'),
      },
    });
    if (error) throw error;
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
      options: { emailRedirectTo: authRedirectUrl('login') },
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
