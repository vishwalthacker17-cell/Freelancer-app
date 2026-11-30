import * as Linking from 'expo-linking';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import { loadAccountSummary, type OnboardingStep } from './accountRepository';
import {
  completeAuthLink,
  getSessionInfo,
  signOut as authSignOut,
  subscribeToAuth,
  type AuthEvent,
} from './authRepository';
import { toAppError, type AppError } from '@/lib/errors';
import type { AccountRole } from '@/lib/supabase/database.types';

/**
 * Account/session state for the whole app. Source of truth:
 *   - "who is signed in" = the Supabase session (restored from secure storage);
 *   - "what they are allowed to be" = the user's own `profiles` row, which
 *     clients cannot modify. The role is NEVER taken from local storage, user
 *     metadata, route params or any form.
 * Route guards use this state to shape the UI only; Row Level Security and
 * server checks are the real access control.
 */

export type Role = AccountRole;
export type { OnboardingStep };

/** One-off messages shown on the login screen. */
export type Notice = 'session_expired' | 'signed_out' | 'password_updated' | null;

export type AccountState =
  | { status: 'loading'; role: null }
  | { status: 'signed_out'; role: null; notice: Notice }
  /** Signed in with Supabase, but the account cannot be used (missing/inactive profile, offline...). */
  | { status: 'error'; role: null; error: AppError }
  | {
      status: 'signed_in';
      role: Role;
      userId: string;
      displayName: string;
      emailVerified: boolean;
      onboardingStep: OnboardingStep;
      /** True while the user is in a password-recovery session (must set a new password). */
      recovery: boolean;
    };

type AccountContextValue = AccountState & {
  /** E-mail awaiting verification after sign-up (memory only; never in a URL). */
  pendingVerificationEmail: string | null;
  setPendingVerificationEmail: (email: string | null) => void;
  /** Re-load the account (e.g. after onboarding finishes or to retry an error). */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  clearNotice: () => void;
  /** Call once the new password was saved to leave the recovery state. */
  finishRecovery: () => void;
  markPasswordUpdated: () => void;
};

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AccountState>({ status: 'loading', role: null });
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  // Refs so event handlers always see current values without re-subscribing.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const userInitiatedSignOut = useRef(false);
  const recoveryRef = useRef(false);
  const emailVerifiedRef = useRef(false);
  const loadSeq = useRef(0);

  const load = useCallback(async (userId: string, emailVerified: boolean) => {
    const seq = ++loadSeq.current;
    emailVerifiedRef.current = emailVerified;
    try {
      const summary = await loadAccountSummary(userId);
      if (seq !== loadSeq.current) return; // a newer load/sign-out superseded this one
      setState({
        status: 'signed_in',
        role: summary.role,
        userId: summary.userId,
        displayName: summary.displayName,
        emailVerified,
        onboardingStep: summary.onboardingStep,
        recovery: recoveryRef.current,
      });
    } catch (e) {
      if (seq !== loadSeq.current) return;
      const err = toAppError(e);
      if (err.kind === 'auth') {
        // The stored session is no longer valid (expired/revoked): clear it and ask to log in.
        userInitiatedSignOut.current = true;
        await authSignOut();
        setState({ status: 'signed_out', role: null, notice: 'session_expired' });
        return;
      }
      setState({ status: 'error', role: null, error: err });
    }
  }, []);

  const handleAuthEvent = useCallback(
    (e: AuthEvent) => {
      const current = stateRef.current;
      switch (e.type) {
        case 'no_session':
          setState({ status: 'signed_out', role: null, notice: null });
          return;
        case 'signed_out': {
          if (current.status === 'signed_out') {
            userInitiatedSignOut.current = false; // already handled (keeps any notice)
            return;
          }
          loadSeq.current++; // cancel any in-flight account load
          recoveryRef.current = false;
          const expired = !userInitiatedSignOut.current && current.status !== 'loading';
          userInitiatedSignOut.current = false;
          setPendingEmail(null);
          setState({ status: 'signed_out', role: null, notice: expired ? 'session_expired' : null });
          return;
        }
        case 'recovery':
          recoveryRef.current = true;
          void load(e.userId, e.emailVerified);
          return;
        case 'session': {
          // Token refreshes and tab-focus re-announcements must not reload the account.
          if (current.status === 'signed_in' && current.userId === e.userId) {
            if (current.emailVerified !== e.emailVerified) setState({ ...current, emailVerified: e.emailVerified });
            return;
          }
          setState({ status: 'loading', role: null });
          void load(e.userId, e.emailVerified);
          return;
        }
      }
    },
    [load],
  );

  useEffect(() => subscribeToAuth(handleAuthEvent), [handleAuthEvent]);

  // Native: e-mail links open the app through a deep link carrying a PKCE code.
  // (On web, supabase-js reads the URL itself.)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const handle = (url: string | null) => {
      if (!url) return;
      if (url.includes('update-password')) recoveryRef.current = true;
      void completeAuthLink(url);
    };
    void Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', (ev) => handle(ev.url));
    return () => sub.remove();
  }, []);

  const refresh = useCallback(async () => {
    const current = stateRef.current;
    const userId = current.status === 'signed_in' ? current.userId : null;
    if (userId) return load(userId, emailVerifiedRef.current);
    // Retrying from an error state: re-read the session through the listener path.
    setState({ status: 'loading', role: null });
    const session = await getSessionInfo();
    if (!session) setState({ status: 'signed_out', role: null, notice: null });
    else await load(session.userId, session.emailVerified);
  }, [load]);

  const signOut = useCallback(async () => {
    userInitiatedSignOut.current = true;
    loadSeq.current++;
    recoveryRef.current = false;
    await authSignOut();
    // Clear everything held in memory for the previous user, then show signed-out.
    setPendingEmail(null);
    setState({ status: 'signed_out', role: null, notice: null });
    userInitiatedSignOut.current = false;
  }, []);

  const clearNotice = useCallback(() => {
    setState((s) => (s.status === 'signed_out' && s.notice ? { ...s, notice: null } : s));
  }, []);

  const finishRecovery = useCallback(() => {
    recoveryRef.current = false;
    setState((s) => (s.status === 'signed_in' ? { ...s, recovery: false } : s));
  }, []);

  const markPasswordUpdated = useCallback(() => {
    setState((s) => (s.status === 'signed_out' ? { ...s, notice: 'password_updated' } : s));
  }, []);

  const value = useMemo<AccountContextValue>(
    () => ({
      ...state,
      pendingVerificationEmail: pendingEmail,
      setPendingVerificationEmail: setPendingEmail,
      refresh,
      signOut,
      clearNotice,
      finishRecovery,
      markPasswordUpdated,
    }),
    [state, pendingEmail, refresh, signOut, clearNotice, finishRecovery, markPasswordUpdated],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount must be used inside <AccountProvider>');
  return ctx;
}

/** Home route for each role. */
export function homeFor(role: Role): '/freelancer/home' | '/company/home' | '/admin/reports' {
  switch (role) {
    case 'freelancer':
      return '/freelancer/home';
    case 'company':
      return '/company/home';
    case 'admin':
      return '/admin/reports';
  }
}

/** Where a signed-in user belongs right now (null = signed out / loading / error). */
export function routeFor(state: AccountState): string | null {
  if (state.status !== 'signed_in') return null;
  if (state.recovery) return '/update-password';
  // Hackathon decision (dashboard first): signed-in accounts go straight to their own role's dashboard; unfinished
  // onboarding is offered there (SetupBanner) and stays available at /onboarding/<step>. Server-side rules are
  // unchanged: applying still needs a complete profile, CV and PAN; publishing still needs company verification.
  return homeFor(state.role);
}
