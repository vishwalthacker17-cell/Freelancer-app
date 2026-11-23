import { useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { Button, Card, Screen } from '@/components';
import { useAccount } from '@/features/auth';
import { colors, fontSize } from '@/theme/tokens';

export default function Welcome() {
  const router = useRouter();
  const { devRolePickerEnabled, devSignInAs } = useAccount();

  return (
    <Screen
      title="Freelancer Marketplace"
      subtitle="Find suitable work. Evaluate real skills. Manage the work in one place."
    >
      <Card>
        <Text style={styles.text}>Placeholder welcome screen. Account creation is not built yet.</Text>
        <Button label="Create account" onPress={() => router.push('/signup')} />
        <Button label="Log in" variant="secondary" onPress={() => router.push('/login')} />
        <Button label="Help and safety" variant="secondary" onPress={() => router.push('/help')} />
      </Card>

      {devRolePickerEnabled ? (
        <Card>
          <Text style={styles.devTitle}>Development preview only</Text>
          <Text style={styles.text}>
            Not real sign-in and not security. Lets you preview the navigation for each role. Absent from
            production builds; real roles will come from the database (Prompt 8).
          </Text>
          <Button label="Preview as Freelancer" variant="secondary" onPress={() => devSignInAs('freelancer')} />
          <Button label="Preview as Company" variant="secondary" onPress={() => devSignInAs('company')} />
          <Button label="Preview as Moderator" variant="secondary" onPress={() => devSignInAs('admin')} />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: fontSize.body, color: colors.text },
  devTitle: { fontSize: fontSize.caption, fontWeight: '700', color: colors.warning, textTransform: 'uppercase' },
});
