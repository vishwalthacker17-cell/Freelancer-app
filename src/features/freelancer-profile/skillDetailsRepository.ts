// Per-skill details: level, years, and the sectors/industries where the skill is
// used. All self-reported (the marketplace does not verify skill levels).
import { MAX_SECTORS_PER_SKILL } from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { SkillLevel } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

export type SkillDetail = {
  skillId: string;
  name: string;
  pending: boolean;
  level: SkillLevel | null;
  years: string;
  sectorIds: number[];
};

async function requireUser(): Promise<string> {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
}

export async function listMySkillDetails(): Promise<SkillDetail[]> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    const [mine, sectors] = await Promise.all([
      supabase.from('freelancer_skills').select('skill_id, level, years').eq('freelancer_id', uid).limit(100),
      supabase.from('freelancer_skill_sectors').select('skill_id, industry_id').eq('freelancer_id', uid).limit(500),
    ]);
    if (mine.error) throw mine.error;
    if (sectors.error) throw sectors.error;
    const ids = (mine.data ?? []).map((r) => r.skill_id);
    if (!ids.length) return [];
    const skills = await supabase.from('skills').select('id, name, status').in('id', ids);
    if (skills.error) throw skills.error;
    const byId = new Map((skills.data ?? []).map((s) => [s.id, s]));
    return (mine.data ?? [])
      .map((r) => ({
        skillId: r.skill_id,
        name: byId.get(r.skill_id)?.name ?? 'Skill',
        pending: byId.get(r.skill_id)?.status === 'pending',
        level: r.level,
        years: r.years === null || r.years === undefined ? '' : String(r.years),
        sectorIds: (sectors.data ?? []).filter((s) => s.skill_id === r.skill_id).map((s) => s.industry_id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (e) {
    logSafe('skillDetails.list', e);
    throw toAppError(e);
  }
}

/** Saves level/years and replaces the skill's sectors (adds and removes the difference). */
export async function saveSkillDetail(skillId: string, input: { level: SkillLevel | null; years: string; sectorIds: number[] }): Promise<void> {
  if (!isUuid(skillId)) throw new AppError('validation', 'That skill could not be found.', 'bad_id');
  if (input.sectorIds.length > MAX_SECTORS_PER_SKILL) throw new AppError('validation', `Choose at most ${MAX_SECTORS_PER_SKILL} sectors.`, 'too_many_sectors');
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    const years = input.years.trim() === '' ? null : Number(input.years.trim());
    const up = await supabase.from('freelancer_skills').update({ level: input.level, years }).eq('freelancer_id', uid).eq('skill_id', skillId);
    if (up.error) throw up.error;

    const cur = await supabase.from('freelancer_skill_sectors').select('industry_id').eq('freelancer_id', uid).eq('skill_id', skillId);
    if (cur.error) throw cur.error;
    const have = new Set((cur.data ?? []).map((r) => r.industry_id));
    const want = new Set(input.sectorIds);
    const remove = [...have].filter((i) => !want.has(i));
    const add = [...want].filter((i) => !have.has(i));
    if (remove.length) {
      const del = await supabase.from('freelancer_skill_sectors').delete().eq('freelancer_id', uid).eq('skill_id', skillId).in('industry_id', remove);
      if (del.error) throw del.error;
    }
    if (add.length) {
      const ins = await supabase.from('freelancer_skill_sectors').insert(add.map((industry_id) => ({ freelancer_id: uid, skill_id: skillId, industry_id })));
      if (ins.error) throw ins.error;
    }
  } catch (e) {
    logSafe('skillDetails.save', e);
    throw toAppError(e);
  }
}
