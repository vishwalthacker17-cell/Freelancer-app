import type { ReactNode } from 'react';

import { Button, ErrorState, LoadingState, Screen, StepProgress } from '@/components';
import type { AppError } from '@/lib/errors';

export const STEP_ORDER = ['details', 'experience', 'skills', 'interests', 'cv', 'verification'] as const;
export type StepName = (typeof STEP_ORDER)[number];

export const STEP_LABEL: Record<StepName, string> = {
  details: 'Your details',
  experience: 'Work experience',
  skills: 'Skills and sectors',
  interests: 'Interested fields',
  cv: 'CV',
  verification: 'PAN verification',
};

export type StepProps = {
  /** onboarding: shows progress and moves forward; edit: saves and returns. */
  mode: 'onboarding' | 'edit';
  /** Called after a successful save/continue. */
  onDone: () => void | Promise<void>;
  /** Optional "Back" (previous onboarding step / profile hub). */
  onBack?: () => void;
};

export function nextStep(step: StepName): StepName | null {
  const i = STEP_ORDER.indexOf(step);
  return STEP_ORDER[i + 1] ?? null;
}
export function previousStep(step: StepName): StepName | null {
  const i = STEP_ORDER.indexOf(step);
  return i > 0 ? (STEP_ORDER[i - 1] ?? null) : null;
}
export function isStepName(v: unknown): v is StepName {
  return typeof v === 'string' && (STEP_ORDER as readonly string[]).includes(v);
}

/** Common page chrome for every step: title, progress (onboarding) and Back. */
export function StepFrame({
  step,
  mode,
  subtitle,
  onBack,
  children,
}: {
  step: StepName;
  mode: StepProps['mode'];
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <Screen title={STEP_LABEL[step]} subtitle={subtitle} width="form" brand={mode === 'onboarding'} crumbs={mode === 'edit' ? [{ label: 'Profile', href: '/freelancer/accounts' }, { label: 'Edit profile', href: '/freelancer/accounts/profile' }, { label: STEP_LABEL[step] }] : undefined}>
      {mode === 'onboarding' ? <StepProgress steps={STEP_ORDER.map((s) => STEP_LABEL[s])} current={STEP_ORDER.indexOf(step)} /> : null}
      {children}
      {onBack ? <Button label={mode === 'onboarding' ? 'Back' : 'Back to profile'} variant="ghost" onPress={onBack} /> : null}
    </Screen>
  );
}

export function StepLoading() {
  return <LoadingState label="Loading" />;
}
export function StepError({ error, onRetry }: { error: AppError; onRetry: () => void }) {
  return <ErrorState kind={error.kind} onRetry={onRetry} />;
}
