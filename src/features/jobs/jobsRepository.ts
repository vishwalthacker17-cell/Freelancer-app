import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type {
  CompanyBadge,
  ExperienceLevel,
  JobType,
  PayStructure,
  PayType,
} from '@/lib/supabase/database.types';
import { asBoolean, asNumber, asString, isIsoTimestamp, isUuid } from '@/lib/validation';

/** Public job fields from the `job_feed` view (open, unexpired jobs only). No private company data. */
export type JobSummary = {
  id: string;
  companyId: string;
  companyName: string;
  /** Honest verification label. `demo_only` is NOT verified. */
  companyBadge: CompanyBadge;
  title: string;
  description: string;
  industryId: number | null;
  roleId: number | null;
  experienceLevel: ExperienceLevel | null;
  jobType: JobType | null;
  payType: PayType | null;
  payStructure: PayStructure | null;
  /** Integer paise (INR minor units). Always show together with `payType`. */
  payMinPaise: number | null;
  payMaxPaise: number | null;
  city: string | null;
  isRemote: boolean;
  deadlineAt: string;
  publishedAt: string;
};

/** Keyset cursor: (published_at, id) of the last item already received. */
export type JobCursor = { publishedAt: string; id: string };
export type JobPage = { items: JobSummary[]; nextCursor: JobCursor | null };

const COLUMNS =
  'id, company_id, company_name, company_badge, title, description, industry_id, role_id, experience_level, ' +
  'job_type, pay_type, pay_structure, pay_min_paise, pay_max_paise, city, is_remote, deadline_at, published_at';

const MAX_PAGE = 50;
const DEFAULT_PAGE = 20;
const BADGES: readonly string[] = ['verified', 'demo_only', 'pending', 'not_verified'];

type Row = Record<string, unknown>;

/** View columns are nullable in the type system; drop any row that lacks required fields. */
function toJobSummary(row: Row): JobSummary | null {
  const id = asString(row.id);
  const companyId = asString(row.company_id);
  const title = asString(row.title);
  const deadlineAt = asString(row.deadline_at);
  const publishedAt = asString(row.published_at);
  const badge = asString(row.company_badge);
  if (!id || !companyId || !title || !deadlineAt || !publishedAt) return null;
  return {
    id,
    companyId,
    companyName: asString(row.company_name) ?? 'Company',
    companyBadge: badge && BADGES.includes(badge) ? (badge as CompanyBadge) : 'not_verified',
    title,
    description: asString(row.description) ?? '',
    industryId: asNumber(row.industry_id),
    roleId: asNumber(row.role_id),
    experienceLevel: asString(row.experience_level) as ExperienceLevel | null,
    jobType: asString(row.job_type) as JobType | null,
    payType: asString(row.pay_type) as PayType | null,
    payStructure: asString(row.pay_structure) as PayStructure | null,
    payMinPaise: asNumber(row.pay_min_paise),
    payMaxPaise: asNumber(row.pay_max_paise),
    city: asString(row.city),
    isRemote: asBoolean(row.is_remote) ?? false,
    deadlineAt,
    publishedAt,
  };
}

/**
 * Open jobs, newest first, keyset-paginated. Server-side filters (industry,
 * role, pay, location) arrive with the discovery task; the page size is capped.
 */
export async function listOpenJobs(opts: { limit?: number; cursor?: JobCursor | null } = {}): Promise<JobPage> {
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? DEFAULT_PAGE), 1), MAX_PAGE);
  const cursor = opts.cursor ?? null;
  if (cursor && !(isIsoTimestamp(cursor.publishedAt) && isUuid(cursor.id))) {
    throw new AppError('validation', 'The list position is no longer valid. Please refresh.', 'bad_cursor');
  }
  try {
    let query = getSupabase()
      .from('job_feed')
      .select(COLUMNS)
      .order('published_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);
    if (cursor) {
      // Both values were validated above, so interpolation is safe.
      query = query.or(
        `published_at.lt."${cursor.publishedAt}",and(published_at.eq."${cursor.publishedAt}",id.lt.${cursor.id})`,
      );
    }
    const { data, error } = await query;
    if (error) throw error;

    const rows = (data ?? []) as unknown as Row[];
    const hasMore = rows.length > limit;
    const items = rows
      .slice(0, limit)
      .map(toJobSummary)
      .filter((j): j is JobSummary => j !== null);
    const last = items[items.length - 1];
    return { items, nextCursor: hasMore && last ? { publishedAt: last.publishedAt, id: last.id } : null };
  } catch (e) {
    logSafe('jobs.listOpenJobs', e);
    throw toAppError(e);
  }
}

/** One open job by id, or null if it is not open/visible to the caller. */
export async function getOpenJob(id: string): Promise<JobSummary | null> {
  if (!isUuid(id)) return null;
  try {
    const { data, error } = await getSupabase().from('job_feed').select(COLUMNS).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? toJobSummary(data as unknown as Row) : null;
  } catch (e) {
    logSafe('jobs.getOpenJob', e);
    throw toAppError(e);
  }
}
