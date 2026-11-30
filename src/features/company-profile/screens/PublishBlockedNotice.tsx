import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getMyCompany } from '../companyRepository';
import { Banner, Button } from '@/components';
import { GST_STATE_TEXT } from '@/shared/content/privacy';
import { spacing } from '@/theme/tokens';

/**
 * Early warning for companies that cannot publish yet (usability test, Prompt 32: an unverified company wrote a whole
 * post and only learned at the last step that it could not publish). Renders nothing while loading, on error, or when
 * publishing is allowed. Display only: the database (`company_can_publish`, `publish_job`) makes the decision.
 */
export function PublishBlockedNotice() {
  const router = useRouter();
  const [state, setState] = useState<{ blocked: boolean; next: string } | null>(null);
  useEffect(() => {
    let alive = true;
    getMyCompany()
      .then((c) => {
        if (!alive || !c || c.canPublish) return;
        const text = GST_STATE_TEXT[c.verification.state] ?? GST_STATE_TEXT.not_started!;
        setState({ blocked: true, next: c.verification.state === 'demo_verified' ? 'A real GST verification is required here.' : text.next });
      })
      .catch(() => undefined); // a hint only; the wizard's last step and the server still enforce the rule
    return () => {
      alive = false;
    };
  }, []);
  if (!state?.blocked) return null;
  return (
    <View style={styles.wrap}>
      <Banner tone="warning">{`You can write and save drafts, but you cannot publish until your company's GST verification is complete. ${state.next}`}</Banner>
      <Button label="Go to GST verification" variant="secondary" onPress={() => router.push('/company/profile/verification' as never)} />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: spacing.sm } });
