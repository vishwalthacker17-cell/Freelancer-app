// Job matching reads and the freelancer's own controls. Matching itself runs in the database from the freelancer's own entries
// and public job fields; this module only calls reviewed functions and parses the result. It makes no model call, builds no score
// and logs nothing about profiles or jobs.
import { parseMatch, parseMatchingPrefs, parseProfileStatus, type MatchFacts, type MatchingPrefs, type ProfileStatus } from './matchModel';
import { parseFeedPage, type FeedJob } from '@/features/discovery/jobFilters';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { isUuid } from '@/lib/validation';

async function guard<T>(tag: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe(tag, e);
    throw toAppError(e);
  }
}

export type Recommended = { job: FeedJob; match: MatchFacts };
export type RecommendationPage = { enabled: boolean; profile: ProfileStatus; total: number; hasMore: boolean; dismissedCount: number; items: Recommended[] };

export const getJobMatch = (jobId: string): Promise<{ match: MatchFacts; profile: ProfileStatus }> => {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  return guard('matching.get', async () => {
    const { data, error } = await getSupabase().rpc('get_job_match', { p_job_id: jobId });
    if (error) throw error;
    const r = (data ?? {}) as { match?: unknown; profile?: unknown };
    const match = parseMatch(r.match);
    if (!match) throw new AppError('not_found', 'We could not find that job.', 'bad_response');
    return { match, profile: parseProfileStatus(r.profile) };
  });
};

export const listRecommended = (offset = 0): Promise<RecommendationPage> =>
  guard('matching.list', async () => {
    const { data, error } = await getSupabase().rpc('list_recommended_jobs', { p_limit: 10, p_offset: Math.max(0, Math.trunc(offset)) });
    if (error) throw error;
    const r = (data ?? {}) as Record<string, unknown>;
    const rawItems = Array.isArray(r.items) ? (r.items as Record<string, unknown>[]) : [];
    const feed = parseFeedPage({ items: rawItems });
    const jobs = new Map((feed?.items ?? []).map((j) => [j.id, j] as const));
    const items = rawItems.flatMap((x) => {
      const job = jobs.get(String(x.id));
      const match = parseMatch(x.match);
      return job && match ? [{ job, match }] : [];
    });
    return {
      enabled: r.enabled !== false, profile: parseProfileStatus(r.profile), total: typeof r.total === 'number' ? r.total : 0,
      hasMore: r.has_more === true, dismissedCount: typeof r.dismissed_count === 'number' ? r.dismissed_count : Number(r.dismissed_count) || 0, items,
    };
  });

export const dismissRecommendation = (jobId: string): Promise<void> => {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  return guard('matching.dismiss', async () => {
    const { error } = await getSupabase().rpc('dismiss_job_recommendation', { p_job_id: jobId });
    if (error) throw error;
  });
};

/** One job, or every dismissed recommendation when `jobId` is omitted. */
export const restoreRecommendations = (jobId?: string): Promise<number> =>
  guard('matching.restore', async () => {
    if (jobId && !isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
    const { data, error } = await getSupabase().rpc('restore_job_recommendations', jobId ? { p_job_id: jobId } : {});
    if (error) throw error;
    return typeof data === 'number' ? data : 0;
  });

export const getMatchingPrefs = (): Promise<MatchingPrefs> =>
  guard('matching.prefs', async () => {
    const { data, error } = await getSupabase().rpc('get_matching_preferences');
    if (error) throw error;
    return parseMatchingPrefs(data);
  });

export const setMatchingPref = (key: 'enabled' | 'use_saved_filters', value: boolean): Promise<void> =>
  guard('matching.setPref', async () => {
    const { error } = await getSupabase().rpc('set_matching_preference', { p_key: key, p_value: value });
    if (error) throw error;
  });
