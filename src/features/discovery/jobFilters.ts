// Pure job-discovery model: the filter state, its validation, the arguments sent to the
// server search, removable chips, saved-filter (de)serialisation and the first-visit
// defaults from "Interested fields". No I/O, so it is unit-tested in Node.
//
// Privacy: filter state never contains a location. "Near me" is not available (no job or
// user coordinates exist in the schema), so nothing location-like is ever stored or sent.
import {
  EXPERIENCE_OPTIONS,
  JOB_TYPE_OPTIONS,
  PAY_BASIS,
  PAY_TYPE_OPTIONS,
  formatPay,
  jobCardFrom,
  rupeesToPaise,
  type ExperienceLevel,
  type JobCard,
  type JobType,
  type PayStructure,
  type PayType,
} from '../job-posting/jobModel.ts';

export type PostedWithin = 1 | 7 | 30;
export type JobSort = 'newest' | 'highest_pay';

export type JobFilters = {
  query: string;
  industryIds: number[];
  roleIds: number[];
  payType: PayType | null;
  payMin: string; // rupees as typed
  payMax: string;
  city: string;
  remoteOnly: boolean;
  jobTypes: JobType[];
  levels: ExperienceLevel[];
  postedWithin: PostedWithin | null;
  sort: JobSort;
};

export const EMPTY_FILTERS: JobFilters = {
  query: '', industryIds: [], roleIds: [], payType: null, payMin: '', payMax: '', city: '', remoteOnly: false,
  jobTypes: [], levels: [], postedWithin: null, sort: 'newest',
};

export const POSTED_OPTIONS: { value: PostedWithin | null; label: string }[] = [
  { value: null, label: 'Any time' },
  { value: 1, label: 'Today' },
  { value: 7, label: 'Last 7 days' },
  { value: 30, label: 'Last 30 days' },
];

/** The core PRD location filter that cannot work yet, with the real reason (shown in the UI). */
export const NEAR_ME = {
  radiiKm: [5, 10, 25, 50] as const,
  available: false,
  reason:
    'Near me needs a job location and your device location. Jobs do not have a map location yet (a separate, approved database change), so distance cannot be calculated honestly. Search by city or Remote instead. Your location is never requested or saved.',
  nearestSortReason: 'Nearest needs job and device locations, which are not available yet, so no distance is shown or invented.',
};

export const COMPANY_BADGE_TEXT: Record<string, { label: string; tone: 'success' | 'warning' | 'info' | 'neutral' }> = {
  verified: { label: 'Company verified', tone: 'success' },
  demo_only: { label: 'Demo verified (demo only)', tone: 'warning' },
  pending: { label: 'Verification pending', tone: 'info' },
  not_verified: { label: 'Not verified', tone: 'neutral' },
};

// ---- validation ---------------------------------------------------------------------------------------------------

export type FilterErrors = Partial<Record<'payType' | 'payMin' | 'payMax' | 'city' | 'sort', string>>;

/** Never compares unlike pay types: amounts and "highest pay" need a pay type. */
export function validateFilters(f: JobFilters): FilterErrors {
  const e: FilterErrors = {};
  const min = f.payMin.trim() ? rupeesToPaise(f.payMin) : null;
  const max = f.payMax.trim() ? rupeesToPaise(f.payMax) : null;
  if (f.payMin.trim() && min === null) e.payMin = 'Enter an amount in ₹ (for example 5000).';
  if (f.payMax.trim() && max === null) e.payMax = 'Enter an amount in ₹ (for example 9000).';
  if ((f.payMin.trim() || f.payMax.trim()) && f.payType === null) e.payType = 'Choose a pay type first: per-project, hourly and monthly pay cannot be compared.';
  if (min !== null && max !== null && min > max) e.payMax = 'The highest pay must not be lower than the lowest pay.';
  if (f.sort === 'highest_pay' && f.payType === null) e.sort = 'Highest pay needs a pay type, because different pay types cannot be compared.';
  if (f.city.trim().length > 80) e.city = 'Use at most 80 characters.';
  if (f.remoteOnly && f.city.trim()) e.city = 'Choose a city or Remote only, not both.';
  return e;
}

export const hasErrors = (f: JobFilters): boolean => Object.keys(validateFilters(f)).length > 0;

/** Arguments for `search_open_jobs`. Only filled-in, valid filters are sent. */
export function toSearchArgs(f: JobFilters, page: { limit: number; offset: number }): Record<string, unknown> {
  const a: Record<string, unknown> = { p_limit: page.limit, p_offset: page.offset, p_sort: f.sort };
  if (f.query.trim()) a.p_query = f.query.trim().slice(0, 80);
  if (f.industryIds.length) a.p_industry_ids = f.industryIds;
  if (f.roleIds.length) a.p_role_ids = f.roleIds;
  if (f.payType) a.p_pay_type = f.payType;
  const min = f.payMin.trim() ? rupeesToPaise(f.payMin) : null;
  const max = f.payMax.trim() ? rupeesToPaise(f.payMax) : null;
  if (min !== null) a.p_pay_min_paise = min;
  if (max !== null) a.p_pay_max_paise = max;
  if (f.city.trim() && !f.remoteOnly) a.p_city = f.city.trim();
  if (f.remoteOnly) a.p_remote_only = true;
  if (f.jobTypes.length) a.p_job_types = f.jobTypes;
  if (f.levels.length) a.p_levels = f.levels;
  if (f.postedWithin) a.p_posted_within_days = f.postedWithin;
  return a;
}

/** A stable key: identical filters give the same key (used to restart the feed when they change). */
export const filterKey = (f: JobFilters): string => JSON.stringify(toSearchArgs(f, { limit: 0, offset: 0 }));

export const isEmptyFilters = (f: JobFilters): boolean => filterKey(f) === filterKey(EMPTY_FILTERS);

// ---- chips ---------------------------------------------------------------------------------------------------------

export type Lookups = { industries: { id: number; name: string }[]; roles: { id: number; industryId: number; name: string }[] };
export type Chip = { key: string; label: string; remove: (f: JobFilters) => JobFilters };

const typeLabel = (v: JobType) => JOB_TYPE_OPTIONS.find((o) => o.value === v)?.label ?? v;
const levelLabel = (v: ExperienceLevel) => EXPERIENCE_OPTIONS.find((o) => o.value === v)?.label ?? v;
const payTypeLabel = (v: PayType) => PAY_TYPE_OPTIONS.find((o) => o.value === v)?.label ?? v;

/** Removing an industry also drops the roles that belong to it (the role list depends on industry). */
export function removeIndustry(f: JobFilters, id: number, roles: Lookups['roles']): JobFilters {
  const dropped = new Set(roles.filter((r) => r.industryId === id).map((r) => r.id));
  return { ...f, industryIds: f.industryIds.filter((x) => x !== id), roleIds: f.roleIds.filter((r) => !dropped.has(r)) };
}

export function activeChips(f: JobFilters, lk: Lookups): Chip[] {
  const chips: Chip[] = [];
  if (f.query.trim()) chips.push({ key: 'q', label: `Search: ${f.query.trim()}`, remove: (x) => ({ ...x, query: '' }) });
  for (const id of f.industryIds) chips.push({ key: `i${id}`, label: lk.industries.find((i) => i.id === id)?.name ?? 'Industry', remove: (x) => removeIndustry(x, id, lk.roles) });
  for (const id of f.roleIds) chips.push({ key: `r${id}`, label: lk.roles.find((r) => r.id === id)?.name ?? 'Role', remove: (x) => ({ ...x, roleIds: x.roleIds.filter((r) => r !== id) }) });
  if (f.payType || f.payMin.trim() || f.payMax.trim()) {
    const min = f.payMin.trim() ? rupeesToPaise(f.payMin) : null;
    const max = f.payMax.trim() ? rupeesToPaise(f.payMax) : null;
    const range = formatPay({ payType: f.payType, payStructure: (min !== null && max !== null ? 'range' : 'fixed') as PayStructure, payMinPaise: min ?? max, payMaxPaise: min !== null && max !== null ? max : null });
    const text = min === null && max === null && f.payType ? `${payTypeLabel(f.payType)} pay` : min !== null && max === null ? `From ${range}` : min === null && max !== null ? `Up to ${range}` : range;
    chips.push({ key: 'pay', label: f.payType ? text : 'Pay', remove: (x) => ({ ...x, payType: null, payMin: '', payMax: '' }) });
  }
  if (f.city.trim()) chips.push({ key: 'city', label: `City: ${f.city.trim()}`, remove: (x) => ({ ...x, city: '' }) });
  if (f.remoteOnly) chips.push({ key: 'remote', label: 'Remote only', remove: (x) => ({ ...x, remoteOnly: false }) });
  for (const t of f.jobTypes) chips.push({ key: `t${t}`, label: typeLabel(t), remove: (x) => ({ ...x, jobTypes: x.jobTypes.filter((v) => v !== t) }) });
  for (const l of f.levels) chips.push({ key: `l${l}`, label: levelLabel(l), remove: (x) => ({ ...x, levels: x.levels.filter((v) => v !== l) }) });
  if (f.postedWithin) chips.push({ key: 'posted', label: POSTED_OPTIONS.find((o) => o.value === f.postedWithin)?.label ?? 'Posted', remove: (x) => ({ ...x, postedWithin: null }) });
  if (f.sort !== 'newest') chips.push({ key: 'sort', label: 'Sort: Highest pay', remove: (x) => ({ ...x, sort: 'newest' }) });
  return chips;
}

// ---- saving ----------------------------------------------------------------------------------------------------------

export const SAVED_VERSION = 1;
const PAY_TYPES: readonly string[] = PAY_TYPE_OPTIONS.map((o) => o.value);
const JOB_TYPES: readonly string[] = JOB_TYPE_OPTIONS.map((o) => o.value);
const LEVELS: readonly string[] = EXPERIENCE_OPTIONS.map((o) => o.value);

/** What is stored in `user_preferences.job_filters`: filters only, never a location. */
export function serializeFilters(f: JobFilters): Record<string, unknown> {
  return {
    version: SAVED_VERSION, query: f.query.trim(), industryIds: f.industryIds, roleIds: f.roleIds, payType: f.payType, payMin: f.payMin.trim(), payMax: f.payMax.trim(),
    city: f.city.trim(), remoteOnly: f.remoteOnly, jobTypes: f.jobTypes, levels: f.levels, postedWithin: f.postedWithin, sort: f.sort,
  };
}

const ints = (v: unknown, max = 50): number[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isInteger(x) && x > 0))].slice(0, max) : []);
const oneOf = <T extends string>(v: unknown, allowed: readonly string[]): T[] => (Array.isArray(v) ? ([...new Set(v.filter((x) => typeof x === 'string' && allowed.includes(x)))] as T[]) : []);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** Tolerant: junk, an old version or an empty object gives null (the caller then uses the defaults). */
export function parseSavedFilters(raw: unknown): JobFilters | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== SAVED_VERSION) return null;
  const pt = typeof r.payType === 'string' && PAY_TYPES.includes(r.payType) ? (r.payType as PayType) : null;
  const posted = r.postedWithin === 1 || r.postedWithin === 7 || r.postedWithin === 30 ? r.postedWithin : null;
  const f: JobFilters = {
    query: text(r.query, 80), industryIds: ints(r.industryIds), roleIds: ints(r.roleIds), payType: pt, payMin: text(r.payMin, 14), payMax: text(r.payMax, 14),
    city: text(r.city, 80), remoteOnly: r.remoteOnly === true, jobTypes: oneOf<JobType>(r.jobTypes, JOB_TYPES), levels: oneOf<ExperienceLevel>(r.levels, LEVELS),
    postedWithin: posted, sort: r.sort === 'highest_pay' ? 'highest_pay' : 'newest',
  };
  return hasErrors(f) ? { ...EMPTY_FILTERS, industryIds: f.industryIds, roleIds: f.roleIds, jobTypes: f.jobTypes, levels: f.levels, postedWithin: f.postedWithin, city: f.remoteOnly ? '' : f.city, remoteOnly: f.remoteOnly } : f;
}

/** First-visit defaults: the freelancer's "Interested fields" (editable at any time). */
export function defaultsFromInterests(interests: { industryId: number; roleId: number | null }[]): JobFilters {
  const industryIds = [...new Set(interests.map((i) => i.industryId))];
  const roleIds = [...new Set(interests.flatMap((i) => (i.roleId === null ? [] : [i.roleId])))];
  return { ...EMPTY_FILTERS, industryIds, roleIds };
}

// ---- feed rows -----------------------------------------------------------------------------------------------------------

export type FeedJob = {
  id: string; companyName: string; companyBadge: string; card: JobCard; badge: { label: string; tone: 'success' | 'warning' | 'info' | 'neutral' };
};
export type FeedPage = { total: number; items: FeedJob[]; hasMore: boolean };

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseFeedPage(raw: unknown): FeedPage | null {
  const r = o(raw);
  if (!Array.isArray(r.items)) return null;
  const items: FeedJob[] = r.items.flatMap((x) => {
    const k = o(x);
    const id = s(k.id);
    const title = s(k.title);
    if (!id || !title) return [];
    const badgeKey = s(k.company_badge) ?? 'not_verified';
    const company = s(k.company_name) ?? 'Company';
    const deadline = s(k.deadline_at);
    const card = jobCardFrom({
      title, company, payType: s(k.pay_type) as PayType | null, payStructure: s(k.pay_structure) as PayStructure | null, payMinPaise: n(k.pay_min_paise), payMaxPaise: n(k.pay_max_paise),
      city: s(k.city), isRemote: k.is_remote === true, jobType: s(k.job_type) as JobType | null, experienceLevel: s(k.experience_level) as ExperienceLevel | null,
      deadlineDate: deadline ? new Date(new Date(deadline).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : '',
      requiredSkillNames: Array.isArray(k.skills) ? k.skills.filter((v): v is string => typeof v === 'string') : [],
    });
    return [{ id, companyName: company, companyBadge: badgeKey, card, badge: COMPANY_BADGE_TEXT[badgeKey] ?? COMPANY_BADGE_TEXT.not_verified! }];
  });
  return { total: n(r.total) ?? items.length, items, hasMore: r.has_more === true };
}

export { PAY_BASIS };
