// Guided (rule-based, NOT AI) filter helper: turns a sentence such as "remote design jobs in Pune" into a
// SUGGESTED set of job filters. It is deterministic: the same sentence always gives the same suggestion.
//
// Safety properties (each is unit-tested):
//  * pure: it never reads the user's account, never touches the filter store and makes no network call, so a
//    suggestion is only a preview until the screen applies it after an explicit confirmation;
//  * the suggestion always passes `validateFilters`, so applying it can never produce an invalid search;
//  * only real taxonomy ids from `Lookups` are used; anything it cannot map is reported, not invented;
//  * amounts are only used together with a pay type, because per-project, hourly and monthly pay are never compared.
//
// A future model-based parser would return the same `FilterSuggestion` shape (see assistantProvider.ts).
import { EMPTY_FILTERS, hasErrors, type JobFilters, type Lookups, type PostedWithin } from '../discovery/jobFilters.ts';
import { rupeesToPaise, type ExperienceLevel, type JobType, type PayType } from '../job-posting/jobModel.ts';

export const MAX_REQUEST_LENGTH = 200;

export type FilterSuggestion = {
  filters: JobFilters;
  /** Plain sentences describing what was understood (shown next to the editable chips). */
  understood: string[];
  /** Things that were NOT applied and why. */
  notes: string[];
  /** True when nothing could be turned into a filter. */
  empty: boolean;
};

const INDUSTRY_WORDS: Record<string, string[]> = {
  it: ['software', 'developer', 'developers', 'programming', 'coding', 'tech', 'information technology', 'devops'],
  design: ['design', 'designer', 'designers', 'designing', 'creative'],
  marketing: ['marketing', 'advertising', 'seo', 'social media'],
  finance: ['finance', 'accounting', 'accounts', 'bookkeeping', 'accountant'],
  construction: ['construction', 'civil'],
  education: ['education', 'teaching', 'teacher', 'tutor', 'tutoring'],
};

const ROLE_WORDS: Record<string, string[]> = {
  'web developer': ['web developer', 'web dev', 'website developer', 'frontend', 'front end', 'backend', 'back end'],
  'mobile app developer': ['mobile app', 'app developer', 'android developer', 'ios developer', 'mobile developer'],
  'data analyst': ['data analyst', 'data analysis'],
  'qa / test engineer': ['qa', 'tester', 'test engineer', 'testing'],
  'ui/ux designer': ['ui ux', 'ui/ux', 'ux designer', 'ui designer', 'ux', 'product designer'],
  'graphic designer': ['graphic designer', 'graphic design', 'graphic', 'logo'],
  'video editor': ['video editor', 'video editing', 'video'],
  'content writer': ['content writer', 'content writing', 'copywriter', 'copywriting', 'writer', 'writing'],
  'social media manager': ['social media manager', 'social media'],
  'seo specialist': ['seo specialist', 'seo'],
  bookkeeper: ['bookkeeper', 'bookkeeping', 'accountant'],
  'financial analyst': ['financial analyst', 'financial analysis'],
  'site supervisor': ['site supervisor', 'site supervision'],
  'cad drafter': ['cad drafter', 'cad', 'drafter', 'draftsman'],
  tutor: ['tutor', 'tutoring', 'teacher'],
  'curriculum designer': ['curriculum designer', 'curriculum'],
};

const FILLER = new Set([
  'find', 'show', 'me', 'get', 'search', 'looking', 'look', 'for', 'want', 'need', 'a', 'an', 'the', 'some', 'any', 'all', 'jobs', 'job', 'work', 'works',
  'freelance', 'freelancer', 'gig', 'gigs', 'role', 'roles', 'opportunities', 'opportunity', 'position', 'positions', 'with', 'that', 'which', 'i', 'can', 'my',
  'please', 'and', 'or', 'in', 'at', 'near', 'around', 'of', 'to', 'is', 'are', 'pay', 'paying', 'based', 'only', 'new', 'latest', 'recent', 'available', 'open',
  'on', 'from', 'be', 'basis', 'rate', 'salary', 'type', 'jobs.', 'me.', 'also', 'who', 'would', 'like', 'do', 'it', 'its',
]);

const AMT = String.raw`(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?)?`;
const CITY_STOP = String.raw`(?:jobs?|roles?|work|with|for|paying|pays?|under|over|above|below|that|full|part|posted|from|this|last|per|and|who|only|please|today|between|at|within)`;
const NOT_A_CITY = new Set(['india', 'my area', 'my city', 'home', 'anywhere', 'any city', 'nearby', 'me']);

const title = (s: string) => s.split(' ').filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

function rupees(num: string | undefined, unit: string | undefined): string | null {
  if (!num) return null;
  const n = Number(num.replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const v = unit === 'k' ? n * 1_000 : unit && unit.startsWith('l') ? n * 100_000 : n;
  const text = String(Math.round(v * 100) / 100);
  return rupeesToPaise(text) === null ? null : text;
}

const hasWord = (text: string, phrase: string) => new RegExp(String.raw`(^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}([^a-z0-9]|$)`).test(text);

/** Parse one sentence. `lookups` are the public taxonomy lists the filter screen already loaded. */
export function suggestFilters(input: string, lookups: Lookups): FilterSuggestion {
  let rest = ` ${input.slice(0, MAX_REQUEST_LENGTH).toLowerCase().replace(/\s+/g, ' ').trim()} `;
  const f: JobFilters = { ...EMPTY_FILTERS };
  const understood: string[] = [];
  const notes: string[] = [];
  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = re.exec(rest);
    if (m) rest = rest.replace(m[0], ' ');
    return m;
  };

  // Remote
  if (take(/\b(remote|remotely|work from home|wfh)\b/)) {
    f.remoteOnly = true;
    understood.push('Remote jobs only.');
  }

  // Experience level
  const levels: ExperienceLevel[] = [];
  if (take(/\b(freshers?|entry[- ]level|beginners?|no experience)\b/)) levels.push('fresher');
  if (take(/\b1\s*(?:-|to)\s*3\s*(?:\+\s*)?years?\b/)) levels.push('years_1_3');
  if (take(/\b(?:3\s*(?:\+|plus)\s*years?|more than 3 years|experienced|seniors?)\b/)) levels.push('years_3_plus');
  if (levels.length) {
    f.levels = levels;
    understood.push('Experience level selected.');
  }

  // Job type
  const types: JobType[] = [];
  if (take(/\bfull[- ]?time\b/)) types.push('full_time');
  if (take(/\bpart[- ]?time\b/)) types.push('part_time');
  if (take(/\bone[- ]?time(?: project)?s?\b/)) types.push('one_time_project');
  if (types.length) {
    f.jobTypes = types;
    understood.push('Job type selected.');
  }

  // Posted within
  let posted: PostedWithin | null = null;
  if (take(/\b(?:posted\s+)?today\b/)) posted = 1;
  else if (take(/\b(?:this|last|past)\s+week\b|\blast\s+7\s+days\b/)) posted = 7;
  else if (take(/\b(?:this|last|past)\s+month\b|\blast\s+30\s+days\b/)) posted = 30;
  if (posted) {
    f.postedWithin = posted;
    understood.push(posted === 1 ? 'Posted today.' : `Posted in the last ${posted} days.`);
  }

  // Pay type
  let payType: PayType | null = null;
  if (take(/\b(?:per|an?)\s+hour\b|\bhourly\b|\/\s*(?:hr|hour)\b/)) payType = 'per_hour';
  else if (take(/\b(?:per|a)\s+month\b|\bmonthly\b|\/\s*month\b/)) payType = 'per_month';
  else if (take(/\bper[- ]project\b|\bfixed[- ]price\b|\bproject basis\b/)) payType = 'per_project';

  // Pay amounts
  let min: string | null = null;
  let max: string | null = null;
  let m = take(new RegExp(String.raw`\bbetween\s+${AMT}\s+(?:and|to)\s+${AMT}`)) ?? take(new RegExp(String.raw`\b${AMT}\s*(?:-|to)\s*${AMT}(?!\s*years?)`));
  if (m) {
    min = rupees(m[1], m[2]);
    max = rupees(m[3], m[4]);
  } else {
    m = take(new RegExp(String.raw`\b(?:above|over|at ?least|minimum|min|more than|from|starting (?:at|from))\s+${AMT}`));
    if (m) min = rupees(m[1], m[2]);
    m = take(new RegExp(String.raw`\b(?:under|below|up ?to|at most|maximum|max|less than|within)\s+${AMT}`));
    if (m) max = rupees(m[1], m[2]);
  }
  const wantsHighest = !!take(/\b(?:highest|best|top)[- ]paying\b|\bhighest pay\b/);

  if ((min || max || wantsHighest) && !payType) {
    notes.push('Pay was not applied: choose a pay type (per project, per hour or per month) first, because different pay types cannot be compared.');
    min = null;
    max = null;
  } else if (payType) {
    f.payType = payType;
    f.payMin = min ?? '';
    f.payMax = max ?? '';
    if (min && max && Number(min) > Number(max)) {
      f.payMin = '';
      f.payMax = '';
      notes.push('The lowest pay was higher than the highest pay, so the amounts were not applied.');
    }
    understood.push(`Pay type: ${payType.replace('per_', 'per ')}${f.payMin || f.payMax ? ' with the amounts you gave' : ''}.`);
    if (wantsHighest) {
      f.sort = 'highest_pay';
      understood.push('Sorted by highest pay.');
    }
  }

  // Role then industry (real ids only)
  const text = rest;
  const roleIds: number[] = [];
  const industryIds: number[] = [];
  const consumed: string[] = [];
  for (const r of lookups.roles) {
    const aliases = [r.name.toLowerCase(), ...(ROLE_WORDS[r.name.toLowerCase()] ?? [])];
    const hit = aliases.find((a) => hasWord(text, a));
    if (hit) {
      if (!roleIds.includes(r.id)) roleIds.push(r.id);
      if (!industryIds.includes(r.industryId)) industryIds.push(r.industryId);
      consumed.push(hit);
    }
  }
  if (roleIds.length === 0) {
    for (const i of lookups.industries) {
      const key = i.name.toLowerCase();
      const words = [key === 'it' ? '' : key, ...(INDUSTRY_WORDS[key] ?? [])].filter(Boolean);
      const hit = words.find((w) => hasWord(text, w)) ?? (key === 'it' && /\bit\s+(?:jobs?|roles?|freelanc\w*|field|sector)\b/.test(text) ? 'it' : undefined);
      if (hit && i.name !== 'Other') {
        industryIds.push(i.id);
        consumed.push(hit);
      }
    }
  } else {
    // a role already implies its industry; an explicit industry word also counts
    for (const i of lookups.industries) {
      const key = i.name.toLowerCase();
      if (industryIds.includes(i.id)) continue;
      if (key !== 'it' && hasWord(text, key)) {
        industryIds.push(i.id);
        consumed.push(key);
      }
    }
  }
  if (roleIds.length) {
    f.roleIds = roleIds;
    understood.push(`Role: ${roleIds.map((id) => lookups.roles.find((r) => r.id === id)?.name ?? 'role').join(', ')}.`);
  }
  if (industryIds.length) {
    f.industryIds = industryIds;
    understood.push(`Industry: ${industryIds.map((id) => lookups.industries.find((i) => i.id === id)?.name ?? 'industry').join(', ')}.`);
  }
  for (const c of consumed) rest = rest.replace(new RegExp(String.raw`(^|[^a-z0-9])${c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?=[^a-z0-9]|$)`), ' ');

  // City (only after "in / at / near / around", and never a word we already used as industry or role)
  const cm = new RegExp(String.raw`\b(?:in|at|near|around)\s+([a-z][a-z .'-]{1,40}?)(?=\s+${CITY_STOP}\b|\s*[,.]|\s*$)`).exec(rest);
  if (cm) {
    const city = cm[1]!.trim();
    rest = rest.replace(cm[0], ' ');
    if (NOT_A_CITY.has(city)) {
      notes.push(`"${title(city)}" is not a city, so no city filter was added. Search by a city name or use Remote.`);
    } else if (f.remoteOnly) {
      notes.push(`Remote only and a city cannot be combined, so "${title(city)}" was not applied. Remove "Remote only" to search ${title(city)} instead.`);
    } else {
      f.city = title(city).slice(0, 80);
      understood.push(`City: ${f.city}.`);
    }
  }

  // Whatever is left becomes a visible, removable keyword search (never hidden).
  const left = rest.replace(/[^a-z0-9+#.\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !FILLER.has(w) && !/^\d+$/.test(w));
  if (left.length) {
    f.query = [...new Set(left)].slice(0, 4).join(' ').slice(0, 80);
    understood.push(`Keyword search: "${f.query}". Remove it if it is not what you meant.`);
  }

  // Never hand back something the filter screen would reject.
  if (hasErrors(f)) {
    notes.push('Some parts could not be combined and were left out.');
    f.payMin = '';
    f.payMax = '';
    if (f.sort === 'highest_pay' && !f.payType) f.sort = 'newest';
    if (f.remoteOnly) f.city = '';
  }

  const empty = understood.length === 0;
  if (empty) notes.push('Nothing could be turned into a filter. Try words like "remote", a city after "in", a field such as design, a pay type, or a level such as fresher.');
  return { filters: f, understood, notes, empty };
}
