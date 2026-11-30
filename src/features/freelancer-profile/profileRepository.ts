import { normalisePhone } from './validation';
import { getSessionEmail } from '@/features/auth/authRepository';
import { getMyProfile, updateMyDisplayName } from '@/features/profiles/profilesRepository';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { EmploymentStatus } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';

export type FreelancerDetails = {
  displayName: string;
  /** From the authenticated account; read-only here. Kept in memory only. */
  email: string | null;
  phone: string;
  age: number | null;
  city: string;
  employmentStatus: EmploymentStatus | null;
  headline: string;
  hasExperienceNote: boolean;
};

export const NO_EXPERIENCE_NOTE = 'No work experience yet';

async function requireUser(): Promise<string> {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
}

/**
 * Minimum eligible age from server configuration (open decision D-01).
 * `null` means "not configured yet": onboarding cannot be completed until an
 * operator sets it (the database also refuses to store an age until then).
 */
export async function getMinimumAge(): Promise<number | null> {
  try {
    const { data, error } = await getSupabase().from('app_settings').select('value').eq('key', 'min_freelancer_age').maybeSingle();
    if (error) throw error;
    const v = data?.value;
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch (e) {
    logSafe('freelancerProfile.minAge', e);
    throw toAppError(e);
  }
}

export async function getDetails(): Promise<FreelancerDetails> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    const [profile, fp, priv, email] = await Promise.all([
      getMyProfile(),
      supabase.from('freelancer_profiles').select('city, employment_status, headline, experience_summary').eq('freelancer_id', uid).maybeSingle(),
      supabase.from('freelancer_private').select('phone, age_years').eq('freelancer_id', uid).maybeSingle(),
      getSessionEmail(),
    ]);
    if (fp.error) throw fp.error;
    if (priv.error) throw priv.error;
    return {
      displayName: profile?.displayName ?? '',
      email,
      phone: priv.data?.phone ?? '',
      age: priv.data?.age_years ?? null,
      city: fp.data?.city ?? '',
      employmentStatus: fp.data?.employment_status ?? null,
      headline: fp.data?.headline ?? '',
      hasExperienceNote: Boolean(fp.data?.experience_summary),
    };
  } catch (e) {
    logSafe('freelancerProfile.getDetails', e);
    throw toAppError(e);
  }
}

export type SaveDetailsInput = {
  displayName: string;
  phone: string;
  age: number;
  city: string;
  employmentStatus: EmploymentStatus;
  headline: string;
};

/**
 * Saves step 1 (idempotent: creates or updates). Phone and age go to the PRIVATE
 * table (owner-only); the database enforces the phone format and the configured
 * minimum age. No address, PAN or other sensitive identifier is written here.
 */
export async function saveDetails(input: SaveDetailsInput): Promise<void> {
  const phone = normalisePhone(input.phone);
  if (!phone) throw new AppError('validation', 'Enter a valid phone number.', 'phone_invalid', null);
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    await updateMyDisplayName(input.displayName);

    const existing = await supabase.from('freelancer_profiles').select('freelancer_id').eq('freelancer_id', uid).maybeSingle();
    if (existing.error) throw existing.error;
    const common = {
      city: input.city.trim(),
      employment_status: input.employmentStatus,
      headline: input.headline.trim() || null,
    };
    const profileWrite = existing.data
      ? await supabase.from('freelancer_profiles').update(common).eq('freelancer_id', uid)
      : await supabase.from('freelancer_profiles').insert({ freelancer_id: uid, ...common });
    if (profileWrite.error) throw profileWrite.error;

    const existingPrivate = await supabase.from('freelancer_private').select('freelancer_id').eq('freelancer_id', uid).maybeSingle();
    if (existingPrivate.error) throw existingPrivate.error;
    const privateWrite = existingPrivate.data
      ? await supabase.from('freelancer_private').update({ phone, age_years: input.age }).eq('freelancer_id', uid)
      : await supabase.from('freelancer_private').insert({ freelancer_id: uid, phone, age_years: input.age });
    if (privateWrite.error) throw privateWrite.error;
  } catch (e) {
    logSafe('freelancerProfile.saveDetails', e);
    throw toAppError(e);
  }
}

/** Marks the experience step as done for people with no work history yet (explicit, visible choice). */
export async function markNoExperience(): Promise<void> {
  try {
    const uid = await requireUser();
    const { error } = await getSupabase().from('freelancer_profiles').update({ experience_summary: NO_EXPERIENCE_NOTE }).eq('freelancer_id', uid);
    if (error) throw error;
  } catch (e) {
    logSafe('freelancerProfile.noExperience', e);
    throw toAppError(e);
  }
}
