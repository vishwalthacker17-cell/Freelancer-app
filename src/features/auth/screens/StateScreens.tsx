import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthFrame } from '../AuthFrame';
import { useAccount } from '../AccountProvider';
import { maskEmail } from '../authLink';
import { ResendForm } from './AuthCallbackScreen';
import { Banner, Button, ErrorState, Icon, LoadingState, Screen } from '@/components';
import { BRAND } from '@/brand/brand';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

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

/**
 * "Check your inbox": shown right after sign-up (signed out; the address is kept in memory only) and when a signed-in
 * session has an unconfirmed address. Masked address, resend with a visible cooldown, and a way back to log in.
 */
export function VerifyEmailPanel({ onBackToLogin }: { onBackToLogin?: () => void }) {
  const account = useAccount();
  const known = account.pendingVerificationEmail;
  return (
    <AuthFrame
      title="Check your inbox"
      subtitle={`We've sent a confirmation link to your email address. Confirm your email to activate your ${BRAND.name} account.`}
      footer={
        account.status === 'signed_in' ? (
          <Button label="Sign out" variant="ghost" onPress={account.signOut} />
        ) : onBackToLogin ? (
          <Button label="Return to log in" variant="ghost" icon="back" onPress={onBackToLogin} />
        ) : null
      }
    >
      {known ? (
        <View style={styles.sentTo} accessible accessibilityLabel={`Sent to ${maskEmail(known)}`}>
          <Icon name="inbox" size={20} color={colors.accentOnTint} />
          <Text style={styles.sentText}>{`Sent to ${maskEmail(known)}`}</Text>
        </View>
      ) : null}
      <View style={styles.steps}>
        {['Open the newest email from Workola (check spam or promotions too).', 'Tap "Confirm email address". It brings you back here and signs you in.', 'The link works once. If it has expired, send a new one below.'].map((line, i) => (
          <View key={line} style={styles.step}>
            <View style={styles.num}><Text style={styles.numText}>{String(i + 1)}</Text></View>
            <Text style={styles.stepText}>{line}</Text>
          </View>
        ))}
      </View>
      <ResendForm fixedEmail={known ?? undefined} />
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  sentTo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.accentTint },
  sentText: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '700', color: colors.accentOnTint },
  steps: { gap: spacing.sm },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  num: { width: 22, height: 22, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '700', color: colors.text },
  stepText: { flex: 1, fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
});
