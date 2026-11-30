import { Redirect } from 'expo-router';

import { routeFor, useAccount } from '@/features/auth';

// Entry: send each visitor to the right place. UX routing only.
export default function Index() {
  const account = useAccount();
  const target = routeFor(account);
  if (account.status === 'signed_out') return <Redirect href="/welcome" />;
  if (target) return <Redirect href={target as never} />;
  return null; // loading / error are rendered by the root layout
}
