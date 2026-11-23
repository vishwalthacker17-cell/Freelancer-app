import { useRouter } from 'expo-router';

import { Button, ErrorState, Screen } from '@/components';
import { homeFor, useAccount } from '@/features/auth';

export default function NotAuthorized() {
  const router = useRouter();
  const account = useAccount();
  const target = account.status === 'signed_in' ? homeFor(account.role) : '/welcome';
  return (
    <Screen title="Not authorized">
      <ErrorState kind="permission_denied" />
      <Button label="Go to your home" onPress={() => router.replace(target)} />
    </Screen>
  );
}
