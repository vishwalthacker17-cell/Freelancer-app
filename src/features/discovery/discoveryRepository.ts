// Live job discovery. All filtering, searching, counting and paging happens in ONE
// server function (`search_open_jobs`, row-level security applies), so the app never
// downloads the jobs table. Saved filters live in the user's own `user_preferences`
// row; a database trigger refuses coordinates, and none are ever collected.
import { parseJobDetail, type JobDetail } from './jobDetail';
import { parseFeedPage, parseSavedFilters, serializeFilters, toSearchArgs, type FeedPage, type JobFilters } from './jobFilters';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

export const PAGE_SIZE = 20;

export async function searchJobs(filters: JobFilters, offset = 0): Promise<FeedPage> {
  try {
    const { data, error } = await getSupabase().rpc('search_open_jobs', toSearchArgs(filters, { limit: PAGE_SIZE, offset: Math.max(0, Math.trunc(offset)) }));
    if (error) throw error;
    const page = parseFeedPage(data);
    if (!page) throw new AppError('unknown', 'We could not load jobs.', 'bad_response');
    return page;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('discovery.search', e); // never logs the search text or filters
    throw toAppError(e);
  }
}

export async function getJobDetail(jobId: string): Promise<JobDetail> {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  try {
    const { data, error } = await getSupabase().rpc('get_job_detail', { p_job_id: jobId });
    if (error) throw error;
    const detail = parseJobDetail(data);
    if (!detail) throw new AppError('not_found', 'We could not find that job.', 'bad_response');
    return detail;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('discovery.detail', e);
    throw toAppError(e);
  }
}

export type RoleLookup = { id: number; industryId: number; name: string };

/** Roles for the selected industries (shared taxonomy). Empty when no industry is selected. */
export async function listRolesFor(industryIds: number[]): Promise<RoleLookup[]> {
  if (!industryIds.length) return [];
  try {
    const { data, error } = await getSupabase().from('job_roles').select('id, industry_id, name').in('industry_id', industryIds).eq('active', true).order('name').limit(300);
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, industryId: r.industry_id, name: r.name }));
  } catch (e) {
    logSafe('discovery.roles', e);
    throw toAppError(e);
  }
}

/** Every role (for chip labels). Small reference table. */
export async function listAllRoles(): Promise<RoleLookup[]> {
  try {
    const { data, error } = await getSupabase().from('job_roles').select('id, industry_id, name').eq('active', true).order('name').limit(500);
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, industryId: r.industry_id, name: r.name }));
  } catch (e) {
    logSafe('discovery.allRoles', e);
    throw toAppError(e);
  }
}

export async function getMyInterests(): Promise<{ industryId: number; roleId: number | null }[]> {
  try {
    const uid = await getCurrentUserId();
    if (!uid) return [];
    const { data, error } = await getSupabase().from('freelancer_interests').select('industry_id, role_id').eq('freelancer_id', uid).limit(100);
    if (error) throw error;
    return (data ?? []).map((r) => ({ industryId: r.industry_id, roleId: r.role_id }));
  } catch (e) {
    logSafe('discovery.interests', e);
    throw toAppError(e);
  }
}

/** The saved filters, or null when nothing valid is saved (the caller then uses the interest defaults). */
export async function getSavedFilters(): Promise<JobFilters | null> {
  try {
    const uid = await getCurrentUserId();
    if (!uid) return null;
    const { data, error } = await getSupabase().from('user_preferences').select('job_filters').eq('user_id', uid).maybeSingle();
    if (error) throw error;
    return parseSavedFilters(data?.job_filters);
  } catch (e) {
    logSafe('discovery.prefsLoad', e);
    return null; // saved filters are a convenience: never block the feed on them
  }
}

export async function saveFilters(filters: JobFilters): Promise<void> {
  try {
    const uid = await getCurrentUserId();
    if (!uid) return;
    const { error } = await getSupabase().from('user_preferences').upsert({ user_id: uid, job_filters: serializeFilters(filters) as never }, { onConflict: 'user_id' });
    if (error) throw error;
  } catch (e) {
    logSafe('discovery.prefsSave', e); // best effort: the filters still apply in this session
  }
}
