import { Stack } from 'expo-router';

import { RoleGuard } from '@/features/auth';
import { AdaptiveShell } from '@/shell';

// Moderator area. The role is assigned only by a controlled server-side
// process (never via profile edit); this guard is UX only.
export default function AdminLayout() {
  return (
    <RoleGuard allow={['admin']}>
      <AdaptiveShell role="admin">
        <Stack screenOptions={{ headerShown: false }} />
      </AdaptiveShell>
    </RoleGuard>
  );
}
