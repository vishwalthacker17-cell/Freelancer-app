import { Stack } from 'expo-router';

import { RoleGuard } from '@/features/auth';
import { AdaptiveShell } from '@/shell';

export default function CompanyLayout() {
  return (
    <RoleGuard allow={['company']}>
      <AdaptiveShell role="company">
        <Stack screenOptions={{ headerShown: false }} />
      </AdaptiveShell>
    </RoleGuard>
  );
}
