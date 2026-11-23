import { Stack, useLocalSearchParams } from 'expo-router';

import { RoleGuard, useAccount } from '@/features/auth';
import { AdaptiveShell, WorkroomShell } from '@/shell';

// Shared by both roles. The guard below is UX only: real access is limited to
// the hired freelancer and the owning company by RLS / Storage policies, not here.
function WorkroomChrome() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const account = useAccount();
  if (account.status !== 'signed_in') return null;
  return (
    <AdaptiveShell role={account.role}>
      <WorkroomShell projectId={projectId}>
        <Stack screenOptions={{ headerShown: false }} />
      </WorkroomShell>
    </AdaptiveShell>
  );
}

export default function WorkroomLayout() {
  return (
    <RoleGuard allow={['freelancer', 'company']}>
      <WorkroomChrome />
    </RoleGuard>
  );
}
