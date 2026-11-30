import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { AboutSection } from '@/features/freelancer-profile/screens/AboutSection';
import { ProfilePreview } from '@/features/freelancer-profile/screens/ProfilePreview';
import { SkillDetailsSection } from '@/features/freelancer-profile/screens/SkillDetailsSection';
import { isStepName } from '@/features/freelancer-profile/screens/StepFrame';
import { StepScreen } from '@/features/freelancer-profile/screens/StepRouter';

// Edit one profile section after onboarding. The onboarding steps reuse their forms
// ("edit" mode); about, skill-details and preview are profile-only sections.
export default function EditSection() {
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section: string }>();
  if (section === 'about') return <AboutSection />;
  if (section === 'skill-details') return <SkillDetailsSection />;
  if (section === 'preview') return <ProfilePreview />;
  if (!isStepName(section)) return <Redirect href="/freelancer/accounts/profile" />;
  const back = () => router.replace('/freelancer/accounts/profile');
  return <StepScreen step={section} mode="edit" onDone={back} onBack={back} />;
}
