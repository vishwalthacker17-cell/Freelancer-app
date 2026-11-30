import { useRouter } from 'expo-router';
import { Image, StyleSheet, Text, View } from 'react-native';

import { getPublicCompany } from '../applyRepository';
import { COMPANY_BADGE_TEXT } from '@/features/discovery/jobFilters';
import { SIZE_OPTIONS } from '@/features/company-profile/validation';
import { logoUrl } from '@/features/company-profile/companyRepository';
import { Button, Card, ErrorState, LoadingState, Screen, StatusBadge } from '@/components';
import { ReportAction } from '@/features/reports/screens/ReportForm';
import { SafetyTips } from '@/features/reports/screens/SafetyTips';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

/** Public company profile. Never shows GSTIN, phone, e-mail or address (the view does not have them). */
export function CompanyProfileScreen({ companyId }: { companyId: string }) {
  const router = useRouter();
  const load = useAsync(() => getPublicCompany(companyId));
  if (load.status === 'loading') return <LoadingState label="Loading company" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  const c = load.data;
  const badge = COMPANY_BADGE_TEXT[c.badge] ?? COMPANY_BADGE_TEXT.not_verified!;
  const size = SIZE_OPTIONS.find((o) => o.value === c.sizeBand)?.label;
  const url = logoUrl(c.logoPath);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/freelancer/home' as never));
  return (
    <Screen title={c.name} subtitle={c.city || undefined} width="reading" crumbs={[{ label: 'Dashboard', href: '/freelancer/home' }, { label: c.name }]} actions={<StatusBadge label={badge.label} tone={badge.tone} />}>
      <Button label="Back" variant="secondary" onPress={back} />
      <Card>
        {url ? <Image source={{ uri: url }} accessibilityLabel="Company logo" style={styles.logo} /> : null}
        <Text style={styles.text}>{c.description || 'Not provided'}</Text>
        {size ? <Text style={styles.small}>{`Size: ${size}`}</Text> : null}
        {c.website ? <Text style={styles.small}>{`Website: ${c.website}`}</Text> : null}
        {c.socialLinks.map((l) => (
          <Text key={l} style={styles.small}>{l}</Text>
        ))}
        <View style={styles.block}>
          <Text style={styles.small}>{`Verification: ${badge.label}. A demo label is not a real verification.`}</Text>
          <Text style={styles.small}>Company contact details are private and are not shown.</Text>
        </View>
      </Card>
      <SafetyTips compact />
      <ReportAction kind="company" id={companyId} label="Report this company" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { width: 72, height: 72, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  block: { gap: spacing.xs },
});
