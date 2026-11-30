import { monthToDate, type ExperienceInput } from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { ContentVisibility } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

export type ExperienceEntry = {
  id: string;
  title: string;
  organisation: string;
  /** YYYY-MM */
  start: string;
  end: string;
  isCurrent: boolean;
  description: string;
  responsibilities: string;
  outcomes: string;
  visibility: ContentVisibility;
  archived: boolean;
};

async function requireUser(): Promise<string> {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
}

const toMonth = (d: string | null) => (d ? d.slice(0, 7) : '');

/** The caller's entries in their chosen order. Archived ones are included only when asked for. */
export async function listExperience(opts: { includeArchived?: boolean } = {}): Promise<ExperienceEntry[]> {
  try {
    const uid = await requireUser();
    let q = getSupabase()
      .from('experience_entries')
      .select('id, title, organisation_label, start_date, end_date, is_current, description, responsibilities, outcomes, visibility, archived_at')
      .eq('freelancer_id', uid);
    if (!opts.includeArchived) q = q.is('archived_at', null);
    const { data, error } = await q.order('sort_order', { ascending: true }).order('start_date', { ascending: false }).limit(50);
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      organisation: r.organisation_label ?? '',
      start: toMonth(r.start_date),
      end: toMonth(r.end_date),
      isCurrent: r.is_current,
      description: r.description ?? '',
      responsibilities: r.responsibilities ?? '',
      outcomes: r.outcomes ?? '',
      visibility: r.visibility,
      archived: r.archived_at !== null,
    }));
  } catch (e) {
    logSafe('experience.list', e);
    throw toAppError(e);
  }
}

function payload(input: ExperienceInput) {
  return {
    title: input.title.trim(),
    organisation_label: input.organisation.trim() || null,
    start_date: monthToDate(input.start),
    end_date: input.isCurrent ? null : monthToDate(input.end),
    is_current: input.isCurrent,
    description: input.description.trim() || null,
    // Optional extras are only written when the caller supplied them (onboarding does not).
    ...(input.responsibilities !== undefined ? { responsibilities: input.responsibilities.trim() || null } : {}),
    ...(input.outcomes !== undefined ? { outcomes: input.outcomes.trim() || null } : {}),
    ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
  };
}

export async function addExperience(input: ExperienceInput): Promise<void> {
  try {
    const uid = await requireUser();
    const { error } = await getSupabase().from('experience_entries').insert({ freelancer_id: uid, ...payload(input) });
    if (error) throw error;
  } catch (e) {
    logSafe('experience.add', e);
    throw toAppError(e);
  }
}

export async function updateExperience(id: string, input: ExperienceInput): Promise<void> {
  if (!isUuid(id)) throw new AppError('validation', 'That entry could not be found.', 'bad_id');
  try {
    const { error } = await getSupabase().from('experience_entries').update(payload(input)).eq('id', id);
    if (error) throw error;
  } catch (e) {
    logSafe('experience.update', e);
    throw toAppError(e);
  }
}

export async function setExperienceArchived(id: string, archived: boolean): Promise<void> {
  if (!isUuid(id)) throw new AppError('validation', 'That entry could not be found.', 'bad_id');
  try {
    const { error } = await getSupabase().from('experience_entries').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id);
    if (error) throw error;
  } catch (e) {
    logSafe('experience.archive', e);
    throw toAppError(e);
  }
}

export async function deleteExperience(id: string): Promise<void> {
  if (!isUuid(id)) throw new AppError('validation', 'That entry could not be found.', 'bad_id');
  try {
    const { error } = await getSupabase().from('experience_entries').delete().eq('id', id);
    if (error) throw error;
  } catch (e) {
    logSafe('experience.delete', e);
    throw toAppError(e);
  }
}

/** Saves a new order atomically (server checks every id belongs to the caller). */
export async function reorderExperience(orderedIds: string[]): Promise<void> {
  if (!orderedIds.every(isUuid)) throw new AppError('validation', 'That entry could not be found.', 'bad_id');
  try {
    const { error } = await getSupabase().rpc('reorder_profile_items', { p_kind: 'experience', p_ids: orderedIds });
    if (error) throw error;
  } catch (e) {
    logSafe('experience.reorder', e);
    throw toAppError(e);
  }
}
