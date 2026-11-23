import { Redirect } from 'expo-router';

import { homeFor, useAccount } from '@/features/auth';

// Entry: send each visitor to the right place. UX routing only.
export default function Index() {
  const account = useAccount();
  if (account.status === 'signed_out') return <Redirect href="/welcome" />;
  return <Redirect href={homeFor(account.role)} />;
}
