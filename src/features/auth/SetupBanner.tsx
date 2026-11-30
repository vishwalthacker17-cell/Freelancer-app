import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAccount } from './AccountProvider';
import { takeAccountCreated } from './signupNotice';
import { Banner, Button } from '@/components';
import { spacing } from '@/theme/tokens';

/**
 * Dashboard-first onboarding prompt (hackathon decision): new accounts land on their dashboard; unfinished setup is
 * offered here and resumes at the account's own next onboarding step. Purely a UX prompt: the server still enforces
 * what each action needs (profile, CV and PAN to apply; company verification to publish in production).
 */
export function SetupBanner() {
  const router = useRouter();
  const account = useAccount();
  const [justCreated] = useState(takeAccountCreated);
  if (account.status !== 'signed_in' || account.role === 'admin') return null;
  const step = account.onboardingStep;
  const unfinished = step !== 'complete';
  if (!justCreated && !unfinished) return null;
  const what = account.role === 'company' ? 'company details and GSTIN verification' : 'details, skills, CV and PAN verification';
  return (
    <View style={styles.wrap}>
      {justCreated ? (
        <Banner tone="success" title="Account created successfully">
          {account.role === 'company' ? 'Welcome to your Employer Dashboard.' : 'Welcome to your Freelancer Dashboard.'}
        </Banner>
      ) : null}
      {unfinished ? (
        <View style={styles.wrap}>
          <Banner tone="info" title="Finish setting up your profile">
            {`Add your ${what} when you are ready. ${account.role === 'company' ? 'Publishing jobs' : 'Applying to jobs'} needs these steps; you can look around first.`}
          </Banner>
          <View style={styles.action}>
            <Button label="Continue setup" icon="forward" iconPosition="end" compact onPress={() => router.push(`/onboarding/${step}` as never)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: spacing.sm }, action: { flexDirection: 'row' } });
