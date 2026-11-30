import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { BRAND } from '@/brand/brand';
import { useAccount } from '@/features/auth';
import { AuthFrame, RoleCards } from '@/features/auth/AuthFrame';
import { signUp } from '@/features/auth/authRepository';
import { validateAccountType, validateSignUp, type AccountType, type FieldErrors, type SignUpField } from '@/features/auth/validation';
import { Banner, Button, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

export default function Signup() {
  const router = useRouter();
  const account = useAccount();
  const params = useLocalSearchParams<{ type?: string }>();
  const [accountType, setAccountType] = useState<AccountType | null>(validateAccountType(params.type ?? null) ? (params.type as AccountType) : null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<SignUpField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const submit = async () => {
    if (busy) return; // double-tap guard
    setFormError(null);
    const found = validateSignUp({ accountType, displayName, email, password, confirmPassword });
    setErrors(found);
    if (Object.keys(found).length > 0 || !accountType) return;

    setBusy(true);
    try {
      const { needsEmailVerification } = await signUp({ accountType, displayName, email, password });
      if (needsEmailVerification) {
        account.setPendingVerificationEmail(email.trim().toLowerCase());
        router.replace('/verify-email');
      }
      // Otherwise a session already exists: the auth listener routes to onboarding.
    } catch (e) {
      const err = toAppError(e);
      if (err.field) setErrors({ [err.field]: err.message });
      else setFormError(err.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <AuthFrame
      title="Create your account"
      subtitle={`Join ${BRAND.name}. Your account type decides which workspace you get.`}
      footer={<Button label="Already have an account? Log in" variant="ghost" onPress={() => router.replace('/login')} />}
    >
        <RoleCards label="I am a" value={accountType} onChange={setAccountType} error={errors.accountType} />
        <TextField label="Your name" required value={displayName} onChangeText={setDisplayName} autoComplete="name" maxLength={80} error={errors.displayName} />
        <TextField
          label="Email"
          required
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
          required
          secure
          value={password}
          onChangeText={setPassword}
          autoComplete="new-password"
          textContentType="newPassword"
          helper="At least 8 characters, with a letter and a number."
          error={errors.password}
        />
        <TextField
          label="Confirm password"
          required
          secure
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          autoComplete="new-password"
          textContentType="newPassword"
          onSubmitEditing={submit}
          error={errors.confirmPassword}
        />
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label="Create account" icon="forward" iconPosition="end" onPress={submit} loading={busy} />
        <Text style={styles.small}>
          Before you share private details, each setup step says why we ask and who can see them.
        </Text>
    </AuthFrame>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });
