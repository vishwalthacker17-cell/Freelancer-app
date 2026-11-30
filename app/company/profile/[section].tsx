import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { isCompanyStep } from '@/features/company-profile/screens/CompanyStepFrame';
import { CompanyStepScreen } from '@/features/company-profile/screens/CompanyStepRouter';

// Edit one company section after onboarding (same forms, "edit" mode).
export default function EditCompanySection() {
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section: string }>();
  if (!isCompanyStep(section)) return <Redirect href="/company/profile" />;
  const back = () => router.replace('/company/profile');
  return <CompanyStepScreen step={section} mode="edit" onDone={back} onBack={back} />;
}
