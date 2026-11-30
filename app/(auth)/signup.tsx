import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { BRAND } from '@/brand/brand';
import { AuthFrame, RoleCards } from '@/features/auth/AuthFrame';
import { signUp } from '@/features/auth/authRepository';
import { markAccountCreated } from '@/features/auth/signupNotice';
import { validateAccountType, validateSignUp, type AccountType, type FieldErrors, type SignUpField } from '@/features/auth/validation';
import { Banner, Button, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

export default function Signup() {
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string }>();
  const [accountType, setAccountType] = useState<AccountType | null>(validateAccountType(params.type ?? null) ? (params.type as AccountType) : null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<SignUpField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [noSession, setNoSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const submit = async () => {
    if (busy) return; // double-tap guard
    setFormError(null);
    setNoSession(false);
    const found = validateSignUp({ accountType, displayName, email, password, confirmPassword });
    setErrors(found);
    if (Object.keys(found).length > 0 || !accountType) return;

    setBusy(true);
    try {
      const { needsEmailVerification } = await signUp({ accountType, displayName, email, password });
      if (needsEmailVerification) {
        // No session came back (email confirmation is still switched on in Supabase). Never pretend the user is in:
        // stay here and say so. Nothing is navigated and no success is shown.
        if (mounted.current) setNoSession(true);
        return;
      }
      // A real Supabase session exists. AccountProvider now loads the trusted profile (role from the sign-up trigger)
      // and routes to the role's dashboard; it shows its error screen instead if the profile could not be loaded,
      // in which case this notice is never displayed.
      markAccountCreated();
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
        {noSession ? (
          <Banner tone="warning" title="Account created, but you are not signed in yet">
            Email confirmation is still switched on for this project, so we could not sign you in. Confirm your email, then log in.
          </Banner>
        ) : null}
        <Button label="Create account" icon="forward" iconPosition="end" onPress={submit} loading={busy} />
        <Text style={styles.small}>
          Before you share private details, each setup step says why we ask and who can see them.
        </Text>
    </AuthFrame>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });
