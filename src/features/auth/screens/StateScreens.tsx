import { useState } from 'react';

import { AuthFrame } from '../AuthFrame';
import { useAccount } from '../AccountProvider';
import { resendVerificationEmail } from '../authRepository';
import { normaliseEmail, validateEmail } from '../validation';
import { Banner, Button, ErrorState, LoadingState, Screen, TextField } from '@/components';
import { BRAND } from '@/brand/brand';
import { toAppError } from '@/lib/errors';

/** Shown while the stored session is restored and the account profile is loaded. */
export function SessionLoading() {
  return (
    <Screen title={BRAND.name} brand scroll={false}>
      <LoadingState label="Restoring your session" />
    </Screen>
  );
}

/**
 * Signed in with Supabase, but the account cannot be used: profile missing,
 * account not active, or the profile could not be loaded (offline / server).
 * Offers Retry (for transient problems) and Sign out.
 */
export function AccountErrorScreen() {
  const account = useAccount();
  const [retrying, setRetrying] = useState(false);
  if (account.status !== 'error') return null;
  const { error } = account;
  const retryable = error.kind === 'network' || error.kind === 'unknown';

  const retry = async () => {
    setRetrying(true);
    try {
      await account.refresh();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <Screen title="We could not open your account">
      <ErrorState kind={error.kind} />
      <Banner tone="error">{error.message}</Banner>
      {retryable ? <Button label="Try again" onPress={retry} loading={retrying} /> : null}
      <Button label="Sign out" variant="secondary" onPress={account.signOut} />
    </Screen>
  );
}

const RESEND_COOLDOWN_MS = 30_000;

/**
 * "Check your email" state. Used after sign-up (signed out, e-mail in memory only)
 * and when a signed-in session has an unverified e-mail address.
 */
export function VerifyEmailPanel({ onBackToLogin }: { onBackToLogin?: () => void }) {
  const account = useAccount();
  const [typedEmail, setTypedEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastSent, setLastSent] = useState(0);

  const known = account.pendingVerificationEmail;

  const resend = async () => {
    const email = known ?? normaliseEmail(typedEmail);
    const problem = known ? null : validateEmail(typedEmail);
    setFieldError(problem);
    if (problem) return;
    if (Date.now() - lastSent < RESEND_COOLDOWN_MS) {
      setMessage({ tone: 'error', text: 'Please wait a moment before requesting another email.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await resendVerificationEmail(email);
      setLastSent(Date.now());
      setMessage({ tone: 'success', text: 'If that address is waiting for verification, a new email is on its way.' });
    } catch (e) {
      setMessage({ tone: 'error', text: toAppError(e).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Check your email" subtitle="Open the link we sent you to verify your address, then log in.">
        {known ? <Banner tone="info">{`We sent a verification link to ${known}.`}</Banner> : null}
        {!known ? (
          <TextField
            label="Email"
            value={typedEmail}
            onChangeText={setTypedEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            error={fieldError ?? undefined}
          />
        ) : null}
        {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
        <Button label="Resend verification email" variant="secondary" onPress={resend} loading={busy} />
        {account.status === 'signed_in' ? (
          <Button label="Sign out" variant="secondary" onPress={account.signOut} />
        ) : onBackToLogin ? (
          <Button label="Back to log in" onPress={onBackToLogin} />
        ) : null}
    </AuthFrame>
  );
}
