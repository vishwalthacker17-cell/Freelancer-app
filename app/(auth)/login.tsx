import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { BRAND } from '@/brand/brand';
import { useAccount } from '@/features/auth';
import { AuthFrame } from '@/features/auth/AuthFrame';
import { signIn } from '@/features/auth/authRepository';
import { validateLogin, type FieldErrors } from '@/features/auth/validation';
import { Banner, Button, TextField } from '@/components';
import { toAppError } from '@/lib/errors';

const NOTICE_TEXT = {
  session_expired: 'Your session has expired. Please log in again.',
  signed_out: 'You have been signed out.',
  password_updated: 'Your password was updated. Please log in with it.',
} as const;

export default function Login() {
  const router = useRouter();
  const account = useAccount();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<'email' | 'password'>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const notice = account.status === 'signed_out' ? account.notice : null;

  const submit = async () => {
    if (busy) return;
    setFormError(null);
    const found = validateLogin({ email, password });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await signIn({ email, password });
      account.clearNotice();
      // Success: the auth listener loads the account and routes by the stored role.
    } catch (e) {
      const err = toAppError(e);
      if (err.code === 'email_not_confirmed') {
        account.setPendingVerificationEmail(email.trim().toLowerCase());
        router.push('/verify-email');
      } else if (err.field) setErrors({ [err.field]: err.message });
      else setFormError(err.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <AuthFrame
      title="Welcome back"
      subtitle={`Log in to your ${BRAND.name} workspace.`}
      footer={<Button label={`New to ${BRAND.name}? Create an account`} variant="ghost" onPress={() => router.replace('/welcome')} />}
    >
        {notice ? <Banner tone={notice === 'password_updated' ? 'success' : 'info'}>{NOTICE_TEXT[notice]}</Banner> : null}
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          error={errors.email}
        />
        <TextField
          label="Password"
          secure
          value={password}
          onChangeText={setPassword}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          error={errors.password}
        />
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label="Log in" icon="forward" iconPosition="end" onPress={submit} loading={busy} />
        <Button label="Forgot your password?" variant="ghost" onPress={() => router.push('/reset-password')} />
    </AuthFrame>
  );
}
