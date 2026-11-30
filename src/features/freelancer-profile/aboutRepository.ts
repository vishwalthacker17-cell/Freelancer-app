// "About" section: short summary, experience summary, optional availability and
// who may see the profile. Everything is the freelancer's own, optional text.
// Availability is stored only if the user chooses to type it.
import { NO_EXPERIENCE_NOTE } from './profileRepository';
import { profileSuggestions, type CompletenessFacts, type Suggestion } from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { ContentVisibility } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';

export type About = {
  summary: string;
  /** The internal "no experience yet" marker is shown as an empty field. */
  experienceSummary: string;
  availability: string;
  visibility: ContentVisibility;
};

async function requireUser(): Promise<string> {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
}

export async function getAbout(): Promise<About> {
  try {
    const uid = await requireUser();
    const { data, error } = await getSupabase()
      .from('freelancer_profiles')
      .select('summary, experience_summary, availability_note, profile_visibility')
      .eq('freelancer_id', uid)
      .maybeSingle();
    if (error) throw error;
    const exp = data?.experience_summary ?? '';
    return {
      summary: data?.summary ?? '',
      experienceSummary: exp === NO_EXPERIENCE_NOTE ? '' : exp,
      availability: data?.availability_note ?? '',
      visibility: data?.profile_visibility ?? 'application_only',
    };
  } catch (e) {
    logSafe('about.get', e);
    throw toAppError(e);
  }
}

export async function saveAbout(input: About): Promise<void> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    let experience = input.experienceSummary.trim();
    if (!experience) {
      // Clearing the text must not silently reopen the onboarding "experience" step
      // for someone with no entries: keep the explicit "no experience yet" marker.
      const { count, error: cErr } = await supabase.from('experience_entries').select('id', { count: 'exact', head: true }).eq('freelancer_id', uid).is('archived_at', null);
      if (cErr) throw cErr;
      experience = (count ?? 0) > 0 ? '' : NO_EXPERIENCE_NOTE;
    }
    const { error } = await supabase
      .from('freelancer_profiles')
      .update({
        summary: input.summary.trim() || null,
        experience_summary: experience || null,
        availability_note: input.availability.trim() || null,
        profile_visibility: input.visibility,
      })
      .eq('freelancer_id', uid);
    if (error) throw error;
  } catch (e) {
    logSafe('about.save', e);
    throw toAppError(e);
  }
}

/** Facts for the missing-field suggestions (counts and booleans only). */
export async function getSuggestions(): Promise<Suggestion[]> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    const [fp, priv, exp, skills, sectors, items] = await Promise.all([
      supabase.from('freelancer_profiles').select('headline, summary, experience_summary, profile_visibility').eq('freelancer_id', uid).maybeSingle(),
      supabase.from('freelancer_private').select('current_cv_version_id').eq('freelancer_id', uid).maybeSingle(),
      supabase.from('experience_entries').select('id', { count: 'exact', head: true }).eq('freelancer_id', uid).is('archived_at', null),
      supabase.from('freelancer_skills').select('skill_id', { count: 'exact', head: true }).eq('freelancer_id', uid),
      supabase.from('freelancer_skill_sectors').select('skill_id').eq('freelancer_id', uid).limit(200),
      supabase.from('portfolio_items').select('id', { count: 'exact', head: true }).eq('freelancer_id', uid).is('archived_at', null),
    ]);
    for (const r of [fp, priv, exp, skills, sectors, items]) if (r.error) throw r.error;
    const facts: CompletenessFacts = {
      hasHeadline: Boolean(fp.data?.headline),
      hasSummary: Boolean(fp.data?.summary),
      hasExperienceOrNote: (exp.count ?? 0) > 0 || Boolean(fp.data?.experience_summary),
      skillCount: skills.count ?? 0,
      skillsWithSectors: new Set((sectors.data ?? []).map((r) => r.skill_id)).size,
      hasPortfolio: (items.count ?? 0) > 0,
      hasCv: Boolean(priv.data?.current_cv_version_id),
      profileShown: fp.data?.profile_visibility === 'logged_in' || fp.data?.profile_visibility === 'public',
    };
    return profileSuggestions(facts);
  } catch (e) {
    logSafe('about.suggestions', e);
    throw toAppError(e);
  }
}
