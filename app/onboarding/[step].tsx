import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { useAccount } from '@/features/auth';
import {
  COMPANY_STEP_ORDER,
  isCompanyStep,
  nextCompanyStep,
  previousCompanyStep,
  type CompanyStepName,
} from '@/features/company-profile/screens/CompanyStepFrame';
import { CompanyStepScreen } from '@/features/company-profile/screens/CompanyStepRouter';
import { isStepName, nextStep, previousStep, STEP_ORDER } from '@/features/freelancer-profile/screens/StepFrame';
import { StepScreen } from '@/features/freelancer-profile/screens/StepRouter';

// Onboarding. Progress is derived from the database, so it survives restarts:
// the user can go back to earlier steps but never skip ahead of the first
// incomplete one. The role shown is the trusted one and cannot be changed here.
export default function Onboarding() {
  const account = useAccount();
  const router = useRouter();
  const { step } = useLocalSearchParams<{ step: string }>();

  if (account.status !== 'signed_in') return null;
  if (account.onboardingStep === 'complete') return <Redirect href="/" />;

  if (account.role === 'company') {
    // Required steps: details, verification. The optional profile step sits between
    // them and can be skipped. Progress is derived from the database (never skip ahead).
    const current: CompanyStepName = account.onboardingStep === 'verification' ? 'verification' : 'details';
    const requested = isCompanyStep(step) ? step : current;
    if (COMPANY_STEP_ORDER.indexOf(requested) > COMPANY_STEP_ORDER.indexOf(current)) {
      return <Redirect href={`/onboarding/${current}` as never} />;
    }
    const goNext = async () => {
      await account.refresh();
      const n = nextCompanyStep(requested);
      router.replace((n ? `/onboarding/${n}` : '/') as never);
    };
    const prev = previousCompanyStep(requested);
    return (
      <CompanyStepScreen
        step={requested}
        mode="onboarding"
        onDone={goNext}
        onBack={prev ? () => router.replace(`/onboarding/${prev}` as never) : undefined}
      />
    );
  }

  const current = account.onboardingStep; // first incomplete step
  const requested = isStepName(step) ? step : current;
  if (STEP_ORDER.indexOf(requested) > STEP_ORDER.indexOf(current)) {
    return <Redirect href={`/onboarding/${current}` as never} />; // no skipping ahead
  }

  const goNext = async () => {
    await account.refresh(); // re-derive progress from the database
    const n = nextStep(requested);
    router.replace((n ? `/onboarding/${n}` : '/') as never);
  };
  const prev = previousStep(requested);

  return <StepScreen step={requested} mode="onboarding" onDone={goNext} onBack={prev ? () => router.replace(`/onboarding/${prev}` as never) : undefined} />;
}
