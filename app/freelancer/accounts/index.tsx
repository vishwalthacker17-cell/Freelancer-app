import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar, Card, ListGroup, ListRow, ResponsiveGrid, Screen, StatusBadge } from '@/components';
import { useAccount } from '@/features/auth';
import { colors, spacing, type as t } from '@/theme/tokens';

/** Accounts hub: who you are, then everything you can manage, in plain groups. */
export default function Accounts() {
  const router = useRouter();
  const account = useAccount();
  const name = account.status === 'signed_in' ? account.displayName : 'Your account';
  const go = (path: string) => router.push(path as never);
  return (
    <Screen title="Accounts" subtitle="Your profile, work samples, notifications and help." width="page">
      <Card>
        <View style={styles.who}>
          <Avatar name={name} size={48} />
          <View style={styles.whoText}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.small}>Freelancer account</Text>
          </View>
        </View>
        <ListRow icon="view" title="See how companies see my profile" description="A preview of what you share when you apply." onPress={() => go('/freelancer/accounts/profile/preview')} />
      </Card>

      <ResponsiveGrid minColumnWidth={380}>
      <ListGroup title="Your profile">
        <ListRow icon="profile" title="Profile" description="Details, work experience, skills and interested fields." onPress={() => go('/freelancer/accounts/profile')} />
        <ListRow icon="portfolio" title="Portfolio" description="Work samples that show what you can do." onPress={() => go('/freelancer/accounts/portfolio')} />
        <ListRow icon="cv" title="CV" description="Upload or replace the CV companies receive when you apply." onPress={() => go('/freelancer/accounts/profile/cv')} />
        <ListRow icon="lock" title="PAN verification" description="Why we ask and where your verification stands." onPress={() => go('/freelancer/accounts/profile/verification')} />
      </ListGroup>

      <ListGroup title="Updates and help">
        <ListRow icon="appearance" title="Appearance and layout" description="Theme, light or dark mode, layout and density." onPress={() => go('/freelancer/accounts/appearance')} />
        <ListRow icon="notifications" title="Notifications" description="Application, project and account updates." onPress={() => go('/freelancer/accounts/notifications')} />
        <ListRow icon="help" title="Help and safety" description="Answers to common questions and safety tips." onPress={() => go('/help')} />
        <ListRow icon="info" title="Plans (not enabled)" accessibilityLabel="Plans, not enabled for this demo" description="Applying is free. Nothing to buy." trailing={<StatusBadge label="Not enabled" tone="neutral" />} onPress={() => go('/freelancer/accounts/plans')} />
      </ListGroup>
      </ResponsiveGrid>
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  whoText: { flex: 1, gap: 2 },
  name: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
