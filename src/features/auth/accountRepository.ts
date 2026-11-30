// Loads the signed-in user's trusted account record.
//
// The role comes ONLY from the user's own `profiles` row (RLS: id = auth.uid()),
// which clients cannot update. It is never read from user metadata, local
// storage, route params or the sign-up form.
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { getMyProfile } from '@/features/profiles/profilesRepository';
import type { AccountRole } from '@/lib/supabase/database.types';

/**
 * The first incomplete required step, derived from the database (so progress
 * survives restarts and devices). Freelancers: details, experience, skills,
 * interests, cv, verification. Companies: details, verification (the optional
 * public-profile step is never required). `complete` = everything required exists.
 */
export type OnboardingStep =
  | 'details'
  | 'experience'
  | 'skills'
  | 'interests'
  | 'cv'
  | 'verification'
  | 'complete';

export type AccountSummary = {
  userId: string;
  role: AccountRole;
  displayName: string;
  onboardingStep: OnboardingStep;
};

async function freelancerStep(userId: string): Promise<OnboardingStep> {
  const supabase = getSupabase();
  const [fp, priv, exp, skills, interests, ver] = await Promise.all([
    supabase.from('freelancer_profiles').select('freelancer_id, experience_summary').eq('freelancer_id', userId).maybeSingle(),
    supabase.from('freelancer_private').select('current_cv_version_id').eq('freelancer_id', userId).maybeSingle(),
    supabase.from('experience_entries').select('id', { count: 'exact', head: true }).eq('freelancer_id', userId).is('archived_at', null),
    supabase.from('freelancer_skills').select('skill_id', { count: 'exact', head: true }).eq('freelancer_id', userId),
    supabase.from('freelancer_interests').select('id', { count: 'exact', head: true }).eq('freelancer_id', userId),
    supabase.from('freelancer_verifications').select('state').eq('freelancer_id', userId).maybeSingle(),
  ]);
  for (const r of [fp, priv, exp, skills, interests, ver]) if (r.error) throw r.error;

  if (!fp.data || !priv.data) return 'details';
  if (!(exp.count ?? 0) && !fp.data.experience_summary) return 'experience';
  if (!(skills.count ?? 0)) return 'skills';
  if (!(interests.count ?? 0)) return 'interests';
  if (!priv.data.current_cv_version_id) return 'cv';
  // "Done" means the PAN step was completed or honestly deferred; it does NOT mean verified.
  if (!ver.data || ver.data.state === 'not_started') return 'verification';
  return 'complete';
}

async function companyStep(): Promise<OnboardingStep> {
  // my_company() returns only the caller's own company (identity = auth.uid()).
  // Required: company details (incl. GSTIN). The GST step is "done" once it was
  // started or honestly deferred; that does NOT mean verified (publishing is
  // gated separately by company_can_publish).
  const { data, error } = await getSupabase().rpc('my_company');
  if (error) throw error;
  const company = data as { gstin?: unknown; verification?: { state?: unknown } } | null;
  if (!company || typeof company.gstin !== 'string' || !company.gstin) return 'details';
  const state = company.verification?.state;
  return state === undefined || state === 'not_started' ? 'verification' : 'complete';
}

async function onboardingStepFor(role: AccountRole, userId: string): Promise<OnboardingStep> {
  if (role === 'admin') return 'complete';
  return role === 'freelancer' ? freelancerStep(userId) : companyStep();
}

/**
 * Loads the trusted profile for the current session. Throws an AppError when the
 * profile is missing (signup trigger did not run) or the account is not active.
 */
export async function loadAccountSummary(userId: string): Promise<AccountSummary> {
  try {
    const profile = await getMyProfile();
    if (!profile || profile.id !== userId) {
      throw new AppError('not_found', 'We could not find your account profile.', 'profile_missing');
    }
    if (profile.accountState !== 'active') {
      throw new AppError('permission_denied', 'This account is not active. Contact support if you think this is a mistake.', 'account_inactive');
    }
    const step = await onboardingStepFor(profile.role, userId);
    return { userId, role: profile.role, displayName: profile.displayName, onboardingStep: step };
  } catch (e) {
    logSafe('account.load', e);
    throw toAppError(e);
  }
}
