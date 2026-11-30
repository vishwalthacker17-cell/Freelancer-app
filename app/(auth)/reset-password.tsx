import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { requestPasswordReset } from '@/features/auth/authRepository';
import { validateEmail } from '@/features/auth/validation';
import { Banner, Button, TextField } from '@/components';
import { AuthFrame } from '@/features/auth/AuthFrame';
import { toAppError } from '@/lib/errors';

export default function ResetPassword() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const submit = async () => {
    if (busy) return;
    setFormError(null);
    const problem = validateEmail(email);
    setError(problem ?? undefined);
    if (problem) return;
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (e) {
      const err = toAppError(e);
      // Only rate limits / network problems are shown; "no such account" is never revealed.
      setFormError(err.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <AuthFrame title="Reset your password" subtitle="We will email you a link to choose a new password.">
        {sent ? (
          <Banner tone="success">
            If an account exists for that email, we have sent a reset link. Check your inbox (and spam folder).
          </Banner>
        ) : (
          <>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="go"
              onSubmitEditing={submit}
              error={error}
            />
            {formError ? <Banner tone="error">{formError}</Banner> : null}
            <Button label="Send reset link" onPress={submit} loading={busy} />
          </>
        )}
        <Button label="Back to log in" variant="ghost" icon="back" onPress={() => router.replace('/login')} />
    </AuthFrame>
  );
}
