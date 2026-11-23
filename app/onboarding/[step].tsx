import { useLocalSearchParams } from 'expo-router';

import { PlaceholderScreen } from '@/components';
import { RoleGuard } from '@/features/auth';

export default function Onboarding() {
  const { step } = useLocalSearchParams<{ step: string }>();
  return (
    <RoleGuard allow={['freelancer', 'company']}>
      <PlaceholderScreen
        title={`Onboarding: ${step}`}
        planned="Role-specific onboarding steps (freelancer: Prompt 9, company: Prompt 10). Never put personal data in this URL."
      />
    </RoleGuard>
  );
}
