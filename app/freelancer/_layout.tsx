import { Stack } from 'expo-router';

import { RoleGuard } from '@/features/auth';
import { AdaptiveShell } from '@/shell';

export default function FreelancerLayout() {
  return (
    <RoleGuard allow={['freelancer']}>
      <AdaptiveShell role="freelancer">
        <Stack screenOptions={{ headerShown: false }} />
      </AdaptiveShell>
    </RoleGuard>
  );
}
