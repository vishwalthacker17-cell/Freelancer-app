// Explainable job matching: parsing the facts the database returns and turning them into plain sentences. No I/O.
//
// There is NO score, percentage, rank number or "fit" label anywhere in this module, and none is ever computed in the app.
// The database returns facts about how a job lines up with what the freelancer entered; this file words them honestly.
// Missing data is never counted against a job: it is reported as missing, with what to add.

export type RoleStatus = 'role' | 'industry' | 'none' | 'unknown';
export type ExperienceStatus = 'match' | 'above' | 'below' | 'unknown';
export type LocationStatus = 'remote_ok' | 'same_city' | 'different_city' | 'remote_only_conflict' | 'unknown';
export type PayStatus = 'no_preference' | 'not_comparable' | 'type_matches' | 'meets' | 'below';

export type MatchFacts = {
  jobId: string;
  skills: { requiredTotal: number; requiredFound: number; requiredFoundNames: string[]; requiredMissingNames: string[]; preferredTotal: number; preferredFound: number; preferredFoundNames: string[]; preferredMissingNames: string[] };
  role: RoleStatus;
  experience: { jobLevel: string | null; years: number | null; status: ExperienceStatus };
  location: { status: LocationStatus; jobCity: string; jobRemote: boolean; profileCity: string; source: string | null; prefersRemote: boolean; comparedCity: string };
  pay: { status: PayStatus; jobPayType: string; preferredPayType: string | null };
  timing: { publishedAt: string; deadlineAt: string; daysUntilDeadline: number };
  conflicts: number;
  candidate: boolean;
  order: { requiredTier: number; roleTier: number; preferredFound: number; conflicts: number };
};
export type ProfileStatus = { hasSkills: boolean; hasInterests: boolean; hasExperience: boolean; enough: boolean; missing: ('skills' | 'interests' | 'experience')[] };

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);

export function parseMatch(raw: unknown): MatchFacts | null {
  const r = o(raw);
  if (typeof r.job_id !== 'string') return null;
  const sk = o(r.skills); const ex = o(r.experience); const lo = o(r.location); const pa = o(r.pay); const ti = o(r.timing); const or = o(r.order);
  return {
    jobId: r.job_id,
    skills: {
      requiredTotal: n(sk.required_total), requiredFound: n(sk.required_found), requiredFoundNames: strs(sk.required_found_names), requiredMissingNames: strs(sk.required_missing_names),
      preferredTotal: n(sk.preferred_total), preferredFound: n(sk.preferred_found), preferredFoundNames: strs(sk.preferred_found_names), preferredMissingNames: strs(sk.preferred_missing_names),
    },
    role: oneOf(o(r.role).status, ['role', 'industry', 'none', 'unknown'], 'unknown'),
    experience: { jobLevel: s(ex.job_level) || null, years: typeof ex.years === 'number' ? ex.years : ex.years === null || ex.years === undefined ? null : Number(ex.years) || null, status: oneOf(ex.status, ['match', 'above', 'below', 'unknown'], 'unknown') },
    location: {
      status: oneOf(lo.status, ['remote_ok', 'same_city', 'different_city', 'remote_only_conflict', 'unknown'], 'unknown'), jobCity: s(lo.job_city), jobRemote: lo.job_remote === true,
      profileCity: s(lo.profile_city), source: s(lo.source) || null, prefersRemote: lo.prefers_remote === true, comparedCity: s(lo.compared_city),
    },
    pay: { status: oneOf(pa.status, ['no_preference', 'not_comparable', 'type_matches', 'meets', 'below'], 'no_preference'), jobPayType: s(pa.job_pay_type), preferredPayType: s(pa.preferred_pay_type) || null },
    timing: { publishedAt: s(ti.published_at), deadlineAt: s(ti.deadline_at), daysUntilDeadline: n(ti.days_until_deadline) },
    conflicts: n(r.conflicts), candidate: r.candidate === true,
    order: { requiredTier: n(or.required_tier), roleTier: n(or.role_tier), preferredFound: n(or.preferred_found), conflicts: n(or.conflicts) },
  };
}

export function parseProfileStatus(raw: unknown): ProfileStatus {
  const r = o(raw);
  const missing = (Array.isArray(r.missing) ? r.missing : []).filter((x): x is 'skills' | 'interests' | 'experience' => x === 'skills' || x === 'interests' || x === 'experience');
  return { hasSkills: r.has_skills === true, hasInterests: r.has_interests === true, hasExperience: r.has_experience === true, enough: r.enough === true, missing };
}

// ---- wording -------------------------------------------------------------------------------------------------------------------------------
export type Tone = 'positive' | 'neutral' | 'info' | 'missing';
export type Line = { tone: Tone; text: string; area: 'skills' | 'preferred' | 'role' | 'experience' | 'location' | 'pay' | 'timing' };

const PAY_BASIS: Record<string, string> = { per_project: 'per project', per_hour: 'per hour', per_month: 'per month' };
const LEVEL_TEXT: Record<string, string> = { fresher: 'a fresher (under about a year of experience)', years_1_3: 'about 1 to 3 years of experience', years_3_plus: 'about 3 or more years of experience' };
const MISSING_FIELD_TEXT: Record<string, string> = { skills: 'your skills', interests: 'your interested fields', experience: 'your work experience' };

export const MATCH_DISCLAIMER = 'This shows how the job lines up with what you entered in your profile and filters. It is not a score, it does not predict whether you will be chosen, and it does not replace reading the job.';
export const NOT_ENOUGH_INFO = 'Not enough profile information to match jobs.';
export const ORDER_EXPLANATION = [
  'Required skills you have: all of them first, then some, then none.',
  'Your selected role first, then your industry, then the rest.',
  'More of the preferred skills you have.',
  'Fewer conflicts first (a different city, experience below the range, or pay below your saved minimum).',
  'Newest first, then the earliest deadline.',
];
export const RECOMMENDATION_RULE = 'A job is recommended when it shares at least one required or preferred skill, your selected role, or your industry with your profile. Searching and filtering always still show every open job.';

export const listNames = (names: string[], max = 4): string => (names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`);
const years = (y: number): string => (Number.isInteger(y) ? String(y) : y.toFixed(1));

/** Sentences for one job, in a fixed order. Every sentence states a fact or names exactly what to add. */
export function explainMatch(m: MatchFacts, profile: ProfileStatus, now: Date = new Date()): Line[] {
  const L: Line[] = [];
  const k = m.skills;
  // required skills
  if (k.requiredTotal === 0) L.push({ area: 'skills', tone: 'neutral', text: 'This job does not list required skills.' });
  else if (!profile.hasSkills) L.push({ area: 'skills', tone: 'missing', text: 'Add skills to your profile so the required skills can be compared.' });
  else {
    L.push({ area: 'skills', tone: k.requiredFound === k.requiredTotal ? 'positive' : k.requiredFound > 0 ? 'neutral' : 'info', text: `${k.requiredFound} of ${k.requiredTotal} required skill${k.requiredTotal === 1 ? '' : 's'} found in your profile.` });
    if (k.requiredMissingNames.length) L.push({ area: 'skills', tone: 'info', text: `Not found in your profile: ${listNames(k.requiredMissingNames)}.` });
  }
  // preferred skills (kept separate)
  if (k.preferredTotal > 0 && profile.hasSkills) L.push({ area: 'preferred', tone: k.preferredFound > 0 ? 'positive' : 'neutral', text: `${k.preferredFound} of ${k.preferredTotal} preferred skill${k.preferredTotal === 1 ? '' : 's'} found.` });
  // industry and role
  if (m.role === 'role') L.push({ area: 'role', tone: 'positive', text: 'Your selected role matches this job.' });
  else if (m.role === 'industry') L.push({ area: 'role', tone: 'positive', text: 'This job is in an industry you selected.' });
  else if (m.role === 'none') L.push({ area: 'role', tone: 'neutral', text: 'This job is outside the roles and industries you selected.' });
  else L.push({ area: 'role', tone: 'missing', text: 'Add your interested fields so role and industry can be compared.' });
  // experience
  const lvl = m.experience.jobLevel ? LEVEL_TEXT[m.experience.jobLevel] : null;
  if (m.experience.status === 'unknown') L.push({ area: 'experience', tone: 'missing', text: lvl && m.experience.years === null ? 'Add your work experience to improve matching.' : 'Experience could not be compared for this job.' });
  else if (m.experience.status === 'match') L.push({ area: 'experience', tone: 'positive', text: `This job asks for ${lvl}; your experience entries add up to about ${years(m.experience.years ?? 0)} years.` });
  else if (m.experience.status === 'above') L.push({ area: 'experience', tone: 'neutral', text: `This job asks for ${lvl}; your entries add up to about ${years(m.experience.years ?? 0)} years, which is more.` });
  else L.push({ area: 'experience', tone: 'info', text: `This job asks for ${lvl}; your entries add up to about ${years(m.experience.years ?? 0)} years. You can still apply.` });
  // location
  const L2 = m.location;
  if (L2.status === 'remote_ok') L.push({ area: 'location', tone: 'positive', text: L2.prefersRemote ? 'Remote work matches your preference.' : 'This is a remote job, so your city does not matter.' });
  else if (L2.status === 'same_city') L.push({ area: 'location', tone: 'positive', text: `This job is in ${L2.jobCity}, which matches your ${L2.source === 'saved_filter' ? 'saved city filter' : 'profile city'}.` });
  else if (L2.status === 'different_city') L.push({ area: 'location', tone: 'info', text: `This job is in ${L2.jobCity}; your ${L2.source === 'saved_filter' ? 'saved city filter' : 'profile city'} is ${L2.comparedCity}. Remote jobs are not affected.` });
  else if (L2.status === 'remote_only_conflict') L.push({ area: 'location', tone: 'info', text: 'This job is on-site, but your saved filter is remote only.' });
  else L.push({ area: 'location', tone: 'missing', text: 'This job does not state a city, so location could not be compared.' });
  // pay
  const jobBasis = PAY_BASIS[m.pay.jobPayType] ?? m.pay.jobPayType;
  const prefBasis = m.pay.preferredPayType ? PAY_BASIS[m.pay.preferredPayType] ?? m.pay.preferredPayType : '';
  if (m.pay.status === 'no_preference') L.push({ area: 'pay', tone: 'missing', text: 'No pay preference is saved, so pay was not used. Choose a pay type and minimum in the job filters to include it.' });
  else if (m.pay.status === 'not_comparable') L.push({ area: 'pay', tone: 'neutral', text: `Pay is counted ${jobBasis} here but your saved pay filter is ${prefBasis}, so they were not compared.` });
  else if (m.pay.status === 'type_matches') L.push({ area: 'pay', tone: 'neutral', text: `Pay is counted the same way as your saved pay filter (${jobBasis}); no minimum is saved, so amounts were not compared.` });
  else if (m.pay.status === 'meets') L.push({ area: 'pay', tone: 'positive', text: 'Pay is at or above your saved minimum.' });
  else L.push({ area: 'pay', tone: 'info', text: 'Pay is below your saved minimum.' });
  // recency and deadline: for ordering and awareness only, never suitability
  const posted = m.timing.publishedAt ? Math.max(0, Math.floor((now.getTime() - new Date(m.timing.publishedAt).getTime()) / 86400000)) : null;
  L.push({ area: 'timing', tone: 'neutral', text: `${posted === null ? '' : posted === 0 ? 'Posted today. ' : `Posted ${posted} day${posted === 1 ? '' : 's'} ago. `}${m.timing.daysUntilDeadline <= 0 ? 'Closes today.' : `Applications close in ${m.timing.daysUntilDeadline} day${m.timing.daysUntilDeadline === 1 ? '' : 's'}.`} Recency and deadline only affect the order.` });
  return L;
}

/** Short version for a card: the two most useful facts first. */
export function summaryLines(m: MatchFacts, profile: ProfileStatus, now?: Date): Line[] {
  const all = explainMatch(m, profile, now);
  const pick = all.filter((l) => l.area === 'skills' && !l.text.startsWith('Not found'))[0];
  const rest = all.filter((l) => (l.area === 'role' || l.area === 'location') && l.tone === 'positive')[0];
  return [pick, rest].filter((x): x is Line => !!x);
}

export function profileGaps(p: ProfileStatus): string {
  if (p.enough && p.missing.length === 0) return '';
  const names = p.missing.map((x) => MISSING_FIELD_TEXT[x] ?? x);
  return p.enough ? `Adding ${names.join(' and ')} would improve matching.` : `${NOT_ENOUGH_INFO} Add ${names.join(' and ')}.`;
}

/** The documented order, mirrored here so the rule is testable: first difference wins; id breaks every tie so the order is stable. */
export function compareRecommended(a: { facts: MatchFacts; id: string }, b: { facts: MatchFacts; id: string }): number {
  const A = a.facts; const B = b.facts;
  return (
    A.order.requiredTier - B.order.requiredTier || A.order.roleTier - B.order.roleTier || B.order.preferredFound - A.order.preferredFound || A.order.conflicts - B.order.conflicts ||
    B.timing.publishedAt.localeCompare(A.timing.publishedAt) || A.timing.deadlineAt.localeCompare(B.timing.deadlineAt) || a.id.localeCompare(b.id)
  );
}

export type MatchingPrefs = { enabled: boolean; useSavedFilters: boolean };
export function parseMatchingPrefs(raw: unknown): MatchingPrefs {
  const r = o(raw);
  return { enabled: r.enabled !== false, useSavedFilters: r.use_saved_filters !== false };
}
