import { CompanyDetailsStep } from './CompanyDetailsStep';
import { CompanyProfileStep } from './CompanyProfileStep';
import type { CompanyStepName, CompanyStepProps } from './CompanyStepFrame';
import { GstVerificationStep } from './GstVerificationStep';

/** Renders the form for one company step. Used by onboarding and by profile editing. */
export function CompanyStepScreen({ step, ...props }: { step: CompanyStepName } & CompanyStepProps) {
  switch (step) {
    case 'details':
      return <CompanyDetailsStep {...props} />;
    case 'profile':
      return <CompanyProfileStep {...props} />;
    case 'verification':
      return <GstVerificationStep {...props} />;
  }
}
