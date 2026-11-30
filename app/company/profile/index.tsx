import { useRouter } from 'expo-router';
import { Image, StyleSheet, Text, View } from 'react-native';

import { getMyCompany, logoUrl, type MyCompany } from '@/features/company-profile/companyRepository';
import { COMPANY_STEP_LABEL, COMPANY_STEP_ORDER } from '@/features/company-profile/screens/CompanyStepFrame';
import { PublishGate } from '@/features/company-profile/screens/PublishGate';
import { SIZE_OPTIONS } from '@/features/company-profile/validation';
import { Avatar, Banner, Card, EmptyState, ErrorState, ListGroup, ListRow, LoadingState, Screen } from '@/components';
import { useAsync } from '@/lib/useAsync';
import { COMPANY_CONTACT_NOTICE } from '@/shared/content/privacy';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

const STEP_HINT: Record<string, string> = {
  details: 'Name, GSTIN, phone and address. Private except the name.',
  profile: 'Description, logo and links freelancers can see.',
  verification: 'Where your GST verification stands.',
};

// Company hub: the public profile preview, the verification state and the publish gate.
export default function CompanyProfile() {
  const router = useRouter();
  const load = useAsync(() => getMyCompany());
  if (load.status === 'loading') return <LoadingState label="Loading your company" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  const company = load.data;
  if (!company) {
    return (
      <Screen title="Company profile">
        <EmptyState message="No company yet. Add your company details to get started." actionLabel="Add company details" onAction={() => router.push('/onboarding/details' as never)} />
      </Screen>
    );
  }
  return (
    <Screen title="Company profile" subtitle="Edit your details and check your verification." width="form">
      <Card>
        <PublishGate company={company} />
      </Card>
      <PublicPreview company={company} />
      <ListGroup title="Manage">
        {COMPANY_STEP_ORDER.map((s) => (
          <ListRow key={s} title={COMPANY_STEP_LABEL[s]} description={STEP_HINT[s]} onPress={() => router.push(`/company/profile/${s}` as never)} />
        ))}
        <ListRow title="Appearance and layout" description="Theme, light or dark mode, layout and density." onPress={() => router.push('/company/profile/appearance' as never)} />
        <ListRow title="Notifications" description="New applications, project updates and account notices." onPress={() => router.push('/company/notifications' as never)} />
      </ListGroup>
      <Banner tone="info">{COMPANY_CONTACT_NOTICE}</Banner>
    </Screen>
  );
}

/** What freelancers can see. Contact details and the GSTIN are deliberately absent. */
function PublicPreview({ company }: { company: MyCompany }) {
  const url = logoUrl(company.logoPath);
  const size = SIZE_OPTIONS.find((o) => o.value === company.sizeBand)?.label;
  return (
    <Card>
      <Text style={styles.heading}>How freelancers see your company</Text>
      <View style={styles.row}>
        {url ? <Image source={{ uri: url }} accessibilityLabel="Company logo" style={styles.logo} /> : <Avatar name={company.name} size={56} />}
        <View style={styles.col}>
          <Text style={styles.name}>{company.name}</Text>
          <Text style={styles.small}>{company.businessCity}</Text>
        </View>
      </View>
      <Text style={styles.text}>{company.description}</Text>
      {size ? <Text style={styles.small}>Size: {size}</Text> : null}
      {company.website ? <Text style={styles.small}>Website: {company.website}</Text> : null}
      {company.socialLinks.map((l) => (
        <Text key={l} style={styles.small}>
          {l}
        </Text>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  col: { flex: 1, gap: spacing.xs },
  logo: { width: 56, height: 56, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  name: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
