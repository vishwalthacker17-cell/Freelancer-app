import { StyleSheet, Text, View } from 'react-native';

import type { MyCompany } from '../companyRepository';
import { Banner, StatusBadge } from '@/components';
import { GST_FAILURE_TEXT, GST_STATE_TEXT } from '@/shared/content/privacy';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

/**
 * Shows whether this company may publish jobs and what to do next. The decision
 * (`canPublish`) is made by the database (`company_can_publish`); this only
 * DISPLAYS it. Hiding or showing this banner never grants or removes anything.
 */
export function PublishGate({ company, showBadge = true }: { company: MyCompany; showBadge?: boolean }) {
  const v = company.verification;
  const text = GST_STATE_TEXT[v.state] ?? GST_STATE_TEXT.not_started!;
  const reason = v.state === 'failed' && v.failureCode ? GST_FAILURE_TEXT[v.failureCode] : undefined;
  return (
    <View style={styles.wrap}>
      {showBadge ? <StatusBadge label={text.label} tone={text.tone} /> : null}
      {company.canPublish ? (
        <Banner tone={v.isDemo ? 'warning' : 'success'}>
          {v.isDemo
            ? 'You can publish jobs in this demo environment only. Demo verification is not real and would not allow publishing in production.'
            : 'Your company is verified. You can publish jobs.'}
        </Banner>
      ) : (
        <Banner tone="warning">
          {v.state === 'demo_verified'
            ? 'You cannot publish jobs: demo verification does not count as verification here. A real GST verification is required.'
            : `You cannot publish jobs yet: your company is not verified. ${text.next}`}
        </Banner>
      )}
      {reason ? <Text style={styles.small}>{reason}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
