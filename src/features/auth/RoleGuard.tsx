import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { useAccount, type Role } from './AccountProvider';

/**
 * Second UX-level guard inside role layouts (the root layout already protects
 * each group). Redirects signed-out users to /welcome and users with the wrong
 * role to /not-authorized. This does NOT protect data; RLS and server-side
 * checks do (see docs/ARCHITECTURE.md section 5).
 */
export function RoleGuard({ allow, children }: { allow: Role[]; children: ReactNode }) {
  const account = useAccount();
  if (account.status === 'loading') return null;
  if (account.status !== 'signed_in') return <Redirect href="/welcome" />;
  if (!allow.includes(account.role)) return <Redirect href="/not-authorized" />;
  return <>{children}</>;
}
