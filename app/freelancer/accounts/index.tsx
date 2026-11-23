import { useRouter } from 'expo-router';

import { Button, Card, PlaceholderScreen } from '@/components';

export default function Accounts() {
  const router = useRouter();
  return (
    <PlaceholderScreen
      title="Accounts"
      planned="Profile, portfolio, CV, verification state, notifications, preferences and help."
    >
      <Card>
        <Button label="Profile" variant="secondary" onPress={() => router.push('/freelancer/accounts/profile')} />
        <Button label="Portfolio" variant="secondary" onPress={() => router.push('/freelancer/accounts/portfolio')} />
        <Button label="Notifications" variant="secondary" onPress={() => router.push('/freelancer/accounts/notifications')} />
      </Card>
    </PlaceholderScreen>
  );
}
