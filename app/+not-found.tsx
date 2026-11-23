import { useRouter } from 'expo-router';

import { Button, ErrorState, Screen } from '@/components';

export default function NotFound() {
  const router = useRouter();
  return (
    <Screen title="Page not found">
      <ErrorState kind="not_found" />
      <Button label="Go to start" onPress={() => router.replace('/')} />
    </Screen>
  );
}
