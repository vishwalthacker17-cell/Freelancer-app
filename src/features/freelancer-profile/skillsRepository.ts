import { validateNewSkillName } from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { getCurrentUserId } from '@/lib/supabase/session';

export type Industry = { id: number; name: string };
export type Skill = { id: string; name: string; industryId: number | null; pending: boolean };

async function requireUser(): Promise<string> {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
}

/** Sectors (the PRD industries; final catalogue pending decision D-06). */
export async function listIndustries(): Promise<Industry[]> {
  try {
    const { data, error } = await getSupabase().from('industries').select('id, name').eq('active', true).order('sort_order');
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, name: r.name }));
  } catch (e) {
    logSafe('skills.industries', e);
    throw toAppError(e);
  }
}

/** Active catalogue skills plus the caller's own pending suggestions (RLS). */
export async function listSkills(): Promise<Skill[]> {
  try {
    const { data, error } = await getSupabase().from('skills').select('id, name, industry_id, status').neq('status', 'rejected').order('name').limit(500);
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, name: r.name, industryId: r.industry_id, pending: r.status === 'pending' }));
  } catch (e) {
    logSafe('skills.list', e);
    throw toAppError(e);
  }
}

export async function getMySkillIds(): Promise<string[]> {
  try {
    const uid = await requireUser();
    const { data, error } = await getSupabase().from('freelancer_skills').select('skill_id').eq('freelancer_id', uid);
    if (error) throw error;
    return (data ?? []).map((r) => r.skill_id);
  } catch (e) {
    logSafe('skills.mine', e);
    throw toAppError(e);
  }
}

/** Replace the caller's skills with exactly `skillIds` (adds and removes the difference). */
export async function saveMySkills(skillIds: string[]): Promise<void> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    const current = new Set(await getMySkillIds());
    const wanted = new Set(skillIds);
    const toAdd = [...wanted].filter((id) => !current.has(id));
    const toRemove = [...current].filter((id) => !wanted.has(id));
    if (toAdd.length) {
      const { error } = await supabase.from('freelancer_skills').insert(toAdd.map((skill_id) => ({ freelancer_id: uid, skill_id })));
      if (error) throw error;
    }
    if (toRemove.length) {
      const { error } = await supabase.from('freelancer_skills').delete().eq('freelancer_id', uid).in('skill_id', toRemove);
      if (error) throw error;
    }
  } catch (e) {
    logSafe('skills.save', e);
    throw toAppError(e);
  }
}

/** Suggest a skill that is not in the catalogue. It stays "pending" until a moderator approves it. */
export async function suggestSkill(name: string, industryId: number | null): Promise<Skill> {
  const problem = validateNewSkillName(name);
  if (problem) throw new AppError('validation', problem, 'skill_name');
  try {
    const uid = await requireUser();
    const { data, error } = await getSupabase()
      .from('skills')
      .insert({ name: name.trim(), industry_id: industryId, suggested_by: uid })
      .select('id, name, industry_id, status')
      .single();
    if (error) {
      if (error.code === '23505') throw new AppError('conflict', 'That skill already exists or was already suggested. Search the list for it.', 'skill_exists');
      throw error;
    }
    return { id: data.id, name: data.name, industryId: data.industry_id, pending: data.status === 'pending' };
  } catch (e) {
    logSafe('skills.suggest', e);
    throw toAppError(e);
  }
}

// ---- interested fields (default job filters) -------------------------------------------------------

export async function getMyInterestIndustryIds(): Promise<number[]> {
  try {
    const uid = await requireUser();
    const { data, error } = await getSupabase().from('freelancer_interests').select('industry_id').eq('freelancer_id', uid).is('role_id', null);
    if (error) throw error;
    return (data ?? []).map((r) => r.industry_id);
  } catch (e) {
    logSafe('interests.mine', e);
    throw toAppError(e);
  }
}

export async function saveMyInterestIndustries(industryIds: number[]): Promise<void> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    const current = new Set(await getMyInterestIndustryIds());
    const wanted = new Set(industryIds);
    const toAdd = [...wanted].filter((id) => !current.has(id));
    const toRemove = [...current].filter((id) => !wanted.has(id));
    if (toAdd.length) {
      const { error } = await supabase.from('freelancer_interests').insert(toAdd.map((industry_id) => ({ freelancer_id: uid, industry_id })));
      if (error) throw error;
    }
    if (toRemove.length) {
      const { error } = await supabase.from('freelancer_interests').delete().eq('freelancer_id', uid).is('role_id', null).in('industry_id', toRemove);
      if (error) throw error;
    }
  } catch (e) {
    logSafe('interests.save', e);
    throw toAppError(e);
  }
}
