import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { BRAND } from '@/brand/brand';
import { Button } from '@/components';
import { AuthFrame, RoleCards } from '@/features/auth/AuthFrame';
import type { AccountType } from '@/features/auth/validation';
import { colors, type as t } from '@/theme/tokens';

// Intentionally public: no personal or marketplace data is shown here.
export default function Welcome() {
  const router = useRouter();
  const [choice, setChoice] = useState<AccountType | null>(null);
  return (
    <AuthFrame
      title="Get started"
      subtitle="Find suitable work. Evaluate real skills. Manage the work in one place."
      footer={
        <>
          <Button label="Already have an account? Log in" variant="ghost" onPress={() => router.push('/login')} />
          <Button label="Help and safety" variant="ghost" icon="help" onPress={() => router.push('/help')} />
        </>
      }
    >
      <RoleCards label={`How will you use ${BRAND.name}?`} value={choice} onChange={setChoice} />
      <Text style={styles.text}>Your account type cannot be changed later from the app.</Text>
      <Button
        label={choice === 'company' ? 'Continue as a company' : choice === 'freelancer' ? 'Continue as a freelancer' : 'Choose an account type'}
        icon="forward"
        iconPosition="end"
        disabled={!choice}
        onPress={() => choice && router.push({ pathname: '/signup', params: { type: choice } })}
      />
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
