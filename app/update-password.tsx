import { useEffect, useRef, useState } from 'react';

import { useAccount } from '@/features/auth';
import { updatePassword } from '@/features/auth/authRepository';
import { validatePasswordChange, type FieldErrors } from '@/features/auth/validation';
import { Banner, Button, Card, Screen, TextField } from '@/components';
import { toAppError } from '@/lib/errors';

// Reachable only during a password-recovery session (see the root layout guard).
export default function UpdatePassword() {
  const account = useAccount();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<'password' | 'confirmPassword'>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const submit = async () => {
    if (busy) return;
    setFormError(null);
    const found = validatePasswordChange({ password, confirmPassword });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await updatePassword(password);
      account.finishRecovery(); // the guard then routes to the right home / onboarding step
    } catch (e) {
      const err = toAppError(e);
      if (err.field === 'password') setErrors({ password: err.message });
      else if (err.kind === 'auth') {
        // The recovery link expired: start over.
        await account.signOut(); // the recovery link expired: start over
      } else setFormError(err.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Screen title="Choose a new password" subtitle="Enter a new password for your account.">
      <Card>
        <TextField label="New password" secure value={password} onChangeText={setPassword} autoComplete="new-password" textContentType="newPassword" helper="At least 8 characters, with a letter and a number." error={errors.password} />
        <TextField label="Confirm new password" secure value={confirmPassword} onChangeText={setConfirmPassword} autoComplete="new-password" textContentType="newPassword" onSubmitEditing={submit} error={errors.confirmPassword} />
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label="Save password" onPress={submit} loading={busy} />
        <Button label="Cancel and sign out" variant="secondary" onPress={account.signOut} />
      </Card>
    </Screen>
  );
}
