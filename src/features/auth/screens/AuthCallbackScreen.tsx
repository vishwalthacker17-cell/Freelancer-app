import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { AuthFrame } from '../AuthFrame';
import { useAccount } from '../AccountProvider';
import { LINK_PROBLEM_TEXT, parseAuthLink, type AuthLink } from '../authLink';
import { confirmFromLink, resendVerificationEmail, type ConfirmResult } from '../authRepository';
import { normaliseEmail, validateEmail } from '../validation';
import { Banner, Button, Icon, LoadingState, TextField, webMotion } from '@/components';
import { toAppError } from '@/lib/errors';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

// The link is read ONCE per page load and its result shared: signing in remounts the screen (the root layout shows
// the session loader in between), and a second attempt would fail because each link works only once.
let pending: Promise<ConfirmResult> | null = null;
function processOnce(): Promise<ConfirmResult> | null {
  if (pending) return pending;
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const link: AuthLink = parseAuthLink(window.location.href);
  // Remove codes and tokens from the address bar and history right away (they are single-use; never shown or logged).
  window.history.replaceState(null, '', window.location.pathname);
  if (link.kind === 'none') return null;
  pending = link.kind === 'error' ? Promise.resolve({ ok: false, problem: link.reason }) : confirmFromLink(link);
  return pending;
}

const RESEND_COOLDOWN_S = 60;

/**
 * /auth/callback: where confirmation emails return to (both roles). Confirms the address with the method the link
 * carries, shows a short success message and continues to the right place for the account's OWN role (new accounts
 * go through onboarding first, as before). Expired, used or invalid links get a clear message and a resend form.
 */
export function AuthCallbackScreen() {
  const router = useRouter();
  const account = useAccount();
  const [job] = useState(processOnce); // idempotent: the link is read and redeemed at most once per page load
  const [result, setResult] = useState<ConfirmResult | 'working' | 'nolink'>(job ? 'working' : 'nolink');

  // Clear the link's parameters from the ROUTER as well (the browser history alone is restored by the router), so the
  // single-use code or token never stays in the address bar, history or a later navigation.
  const params = useLocalSearchParams();
  const hasParams = Object.keys(params).length > 0;
  useEffect(() => {
    if (hasParams) router.replace('/auth/callback' as never);
  }, [hasParams, router]);

  useEffect(() => {
    const p = job;
    if (!p) return;
    let alive = true;
    void p.then((r) => alive && setResult(r));
    return () => {
      alive = false;
    };
  }, [job]);

  const confirmed = (result !== 'working' && result !== 'nolink' && result.ok) || (account.status === 'signed_in' && account.emailVerified);
  const recovery = result !== 'working' && result !== 'nolink' && result.ok && result.recovery;

  // Brief success message, then continue (the root route sends freelancers and companies to their own home).
  useEffect(() => {
    if (!confirmed || account.status !== 'signed_in') return;
    const to = setTimeout(() => router.replace((recovery ? '/update-password' : '/') as never), 1400);
    return () => clearTimeout(to);
  }, [confirmed, recovery, account.status, router]);

  if (confirmed) {
    return (
      <AuthFrame title="Email confirmed" subtitle="Your Workola account is active.">
        <View {...webMotion({ fhAnim: 'check' })} style={styles.okIcon}><Icon name="check" size={28} color={colors.onAccent} /></View>
        <Text accessibilityLiveRegion="polite" style={styles.text}>{account.status === 'signed_in' ? 'Taking you to your workspace…' : 'Signing you in…'}</Text>
        <LoadingState label="Continuing" />
      </AuthFrame>
    );
  }
  if (result === 'working') {
    return (
      <AuthFrame title="Confirming your email" subtitle="This takes a moment.">
        <LoadingState label="Confirming your email" />
      </AuthFrame>
    );
  }
  const problem = result === 'nolink' ? 'invalid' : result.ok ? 'unknown' : result.problem;
  const copy = LINK_PROBLEM_TEXT[problem];
  return (
    <AuthFrame
      title={copy.title}
      subtitle={result === 'nolink' ? 'This page is opened from the link in your confirmation email.' : undefined}
      footer={<Button label="Back to log in" variant="ghost" icon="back" onPress={() => router.replace('/login')} />}
    >
      <Banner tone={problem === 'other_device' ? 'success' : 'warning'}>{copy.body}</Banner>
      {problem === 'other_device' ? <Button label="Log in" icon="forward" iconPosition="end" onPress={() => router.replace('/login')} /> : <ResendForm initialEmail={account.pendingVerificationEmail ?? ''} />}
    </AuthFrame>
  );
}

/** Request a fresh confirmation link (with a visible cooldown so the button cannot spam the mail provider). */
export function ResendForm({ initialEmail, fixedEmail }: { initialEmail?: string; fixedEmail?: string }) {
  const [email, setEmail] = useState(initialEmail ?? '');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const to = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(to);
  }, [wait]);

  const send = async () => {
    const target = fixedEmail ?? normaliseEmail(email);
    const problem = fixedEmail ? null : validateEmail(email);
    setFieldError(problem);
    if (problem || busy || wait > 0) return;
    setBusy(true);
    setMessage(null);
    try {
      await resendVerificationEmail(target);
      setWait(RESEND_COOLDOWN_S);
      setMessage({ tone: 'success', text: 'If that address is waiting for confirmation, a new link is on its way. Open the newest email; older links stop working.' });
    } catch (e) {
      const err = toAppError(e);
      setMessage({ tone: 'error', text: err.kind === 'network' ? 'We could not reach Workola. Check your connection and try again.' : err.message });
      if (err.code === 'over_email_send_rate_limit' || /rate/i.test(err.message)) setWait(RESEND_COOLDOWN_S);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.resend}>
      {fixedEmail ? null : <TextField label="Your email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={fieldError ?? undefined} />}
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      <Button
        label={wait > 0 ? `Resend available in ${wait}s` : 'Resend confirmation email'}
        icon="refresh"
        variant="secondary"
        disabled={wait > 0}
        loading={busy}
        accessibilityLabel={wait > 0 ? `Resend available in ${wait} seconds` : 'Resend confirmation email'}
        onPress={send}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text, textAlign: 'center' },
  okIcon: { alignSelf: 'center', width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  resend: { gap: spacing.md },
});
