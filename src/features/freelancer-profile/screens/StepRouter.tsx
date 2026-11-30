import { CvStep } from './CvStep';
import { DetailsStep } from './DetailsStep';
import { ExperienceStep } from './ExperienceStep';
import { InterestsStep } from './InterestsStep';
import { SkillsStep } from './SkillsStep';
import { VerificationStep } from './VerificationStep';
import type { StepName, StepProps } from './StepFrame';

/** Renders the form for one step. Used by onboarding and by profile editing. */
export function StepScreen({ step, ...props }: { step: StepName } & StepProps) {
  switch (step) {
    case 'details':
      return <DetailsStep {...props} />;
    case 'experience':
      return <ExperienceStep {...props} />;
    case 'skills':
      return <SkillsStep {...props} />;
    case 'interests':
      return <InterestsStep {...props} />;
    case 'cv':
      return <CvStep {...props} />;
    case 'verification':
      return <VerificationStep {...props} />;
  }
}
