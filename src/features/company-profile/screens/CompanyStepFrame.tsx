import type { ReactNode } from 'react';

import { Button, ErrorState, LoadingState, Screen, StepProgress } from '@/components';
import type { AppError } from '@/lib/errors';

export const COMPANY_STEP_ORDER = ['details', 'profile', 'verification'] as const;
export type CompanyStepName = (typeof COMPANY_STEP_ORDER)[number];

export const COMPANY_STEP_LABEL: Record<CompanyStepName, string> = {
  details: 'Company details',
  profile: 'Public profile (optional)',
  verification: 'GST verification',
};

export type CompanyStepProps = {
  /** onboarding: shows progress and moves forward; edit: saves and returns. */
  mode: 'onboarding' | 'edit';
  onDone: () => void | Promise<void>;
  onBack?: () => void;
};

export function isCompanyStep(v: unknown): v is CompanyStepName {
  return typeof v === 'string' && (COMPANY_STEP_ORDER as readonly string[]).includes(v);
}
export function nextCompanyStep(step: CompanyStepName): CompanyStepName | null {
  return COMPANY_STEP_ORDER[COMPANY_STEP_ORDER.indexOf(step) + 1] ?? null;
}
export function previousCompanyStep(step: CompanyStepName): CompanyStepName | null {
  const i = COMPANY_STEP_ORDER.indexOf(step);
  return i > 0 ? (COMPANY_STEP_ORDER[i - 1] ?? null) : null;
}

export function CompanyStepFrame({
  step,
  mode,
  subtitle,
  onBack,
  children,
}: {
  step: CompanyStepName;
  mode: CompanyStepProps['mode'];
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <Screen title={COMPANY_STEP_LABEL[step]} subtitle={subtitle} width="form" brand={mode === 'onboarding'} crumbs={mode === 'edit' ? [{ label: 'Company profile', href: '/company/profile' }, { label: COMPANY_STEP_LABEL[step] }] : undefined}>
      {mode === 'onboarding' ? <StepProgress steps={COMPANY_STEP_ORDER.map((s) => COMPANY_STEP_LABEL[s])} current={COMPANY_STEP_ORDER.indexOf(step)} /> : null}
      {children}
      {onBack ? <Button label={mode === 'onboarding' ? 'Back' : 'Back to company profile'} variant="ghost" onPress={onBack} /> : null}
    </Screen>
  );
}

export function CompanyStepLoading() {
  return <LoadingState label="Loading" />;
}
export function CompanyStepError({ error, onRetry }: { error: AppError; onRetry: () => void }) {
  return <ErrorState kind={error.kind} onRetry={onRetry} />;
}
