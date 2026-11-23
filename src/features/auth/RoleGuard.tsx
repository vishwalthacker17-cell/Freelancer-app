import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { useAccount, type Role } from './AccountProvider';

/**
 * UX-level route guard. Redirects signed-out users to /welcome and users with
 * the wrong role to /not-authorized. This does NOT protect data; RLS and
 * server-side checks do (see docs/ARCHITECTURE.md section 5).
 */
export function RoleGuard({ allow, children }: { allow: Role[]; children: ReactNode }) {
  const account = useAccount();
  if (account.status === 'signed_out') return <Redirect href="/welcome" />;
  if (!allow.includes(account.role)) return <Redirect href="/not-authorized" />;
  return <>{children}</>;
}
