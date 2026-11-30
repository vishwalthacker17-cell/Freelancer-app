// Pure form validation for freelancer onboarding / profile edit. Usability only:
// the database re-checks everything (phone format, minimum age, lengths, CV mime
// and size) and is the real boundary.
import { isValidPanFormat, normalisePan } from '../../../supabase/functions/_shared/pan.ts';
import type { ContentVisibility, EmploymentStatus, SkillLevel } from '@/lib/supabase/database.types';

export type Errors<K extends string> = Partial<Record<K, string>>;

export const EMPLOYMENT_OPTIONS: { value: EmploymentStatus; label: string }[] = [
  { value: 'employed', label: 'Employed' },
  { value: 'unemployed', label: 'Unemployed' },
  { value: 'student', label: 'Student' },
  { value: 'freelancing', label: 'Freelancing' },
];

// ---- details -------------------------------------------------------------------------------

/** "98765 43210" / "+91 98765-43210" -> "+919876543210". Returns null if unusable. */
export function normalisePhone(value: string): string | null {
  const compact = value.replace(/[\s\-().]/g, '');
  if (/^[6-9][0-9]{9}$/.test(compact)) return `+91${compact}`; // Indian mobile without country code
  if (/^0[6-9][0-9]{9}$/.test(compact)) return `+91${compact.slice(1)}`;
  if (/^\+[1-9][0-9]{7,14}$/.test(compact)) return compact;
  return null;
}

/** Heuristic only: city or area, never a street address / pin code. */
export function looksLikeAddress(value: string): boolean {
  return /\d{3,}/.test(value) || (value.match(/,/g)?.length ?? 0) >= 2 || /\b(flat|house|plot|door|street|road|apartment|apt)\b/i.test(value);
}

export type DetailsInput = {
  displayName: string;
  phone: string;
  age: string;
  city: string;
  employmentStatus: EmploymentStatus | null;
  headline: string;
};
export type DetailsField = keyof DetailsInput;

/** `minAge` is read from server configuration (decision D-01): never hard-coded here. */
export function validateDetails(input: DetailsInput, minAge: number | null): Errors<DetailsField> {
  const e: Errors<DetailsField> = {};
  const name = input.displayName.trim();
  if (!name) e.displayName = 'Enter your name.';
  else if (name.length > 80) e.displayName = 'Use at most 80 characters.';

  if (!input.phone.trim()) e.phone = 'Enter your phone number.';
  else if (!normalisePhone(input.phone)) e.phone = 'Enter a valid phone number (10-digit Indian mobile, or with a country code like +44…).';

  if (!input.age.trim()) e.age = 'Enter your age.';
  else if (!/^\d{1,3}$/.test(input.age.trim())) e.age = 'Enter your age as a whole number.';
  else {
    const age = Number(input.age.trim());
    if (age > 120) e.age = 'Enter a valid age.';
    else if (minAge !== null && age < minAge) e.age = `You must be at least ${minAge} to use the marketplace.`;
  }

  const city = input.city.trim();
  if (!city) e.city = 'Enter your city or area.';
  else if (city.length > 80) e.city = 'Use at most 80 characters.';
  else if (looksLikeAddress(city)) e.city = 'Enter only your city or area, not a full address.';

  if (!input.employmentStatus) e.employmentStatus = 'Choose your current employment status.';
  if (input.headline.length > 120) e.headline = 'Use at most 120 characters.';
  return e;
}

// ---- experience ----------------------------------------------------------------------------

export type ExperienceInput = {
  title: string;
  organisation: string;
  start: string; // YYYY-MM
  end: string; // YYYY-MM or ''
  isCurrent: boolean;
  description: string;
  /** Optional extras (profile editing). Omitted by onboarding callers. */
  responsibilities?: string;
  outcomes?: string;
  visibility?: ContentVisibility;
};
export type ExperienceField = keyof ExperienceInput;

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function monthToDate(month: string): string {
  return `${month}-01`;
}

export function validateExperience(input: ExperienceInput, today: Date = new Date()): Errors<ExperienceField> {
  const e: Errors<ExperienceField> = {};
  if (!input.title.trim()) e.title = 'Enter your role or project title.';
  else if (input.title.trim().length > 120) e.title = 'Use at most 120 characters.';
  if (input.organisation.length > 120) e.organisation = 'Use at most 120 characters.';
  const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

  if (!MONTH.test(input.start)) e.start = 'Enter the start month as YYYY-MM (for example 2024-06).';
  else if (input.start > thisMonth) e.start = 'The start month cannot be in the future.';

  if (input.isCurrent) {
    // a current role has no end date
  } else if (!input.end) e.end = 'Enter the end month, or tick "I currently do this".';
  else if (!MONTH.test(input.end)) e.end = 'Enter the end month as YYYY-MM.';
  else if (!e.start && input.end < input.start) e.end = 'The end month cannot be before the start month.';
  else if (input.end > thisMonth) e.end = 'The end month cannot be in the future.';

  if (input.description.length > 2000) e.description = 'Use at most 2000 characters.';
  if ((input.responsibilities ?? '').length > 2000) e.responsibilities = 'Use at most 2000 characters.';
  if ((input.outcomes ?? '').length > 2000) e.outcomes = 'Use at most 2000 characters.';
  return e;
}

// ---- skills / interests -----------------------------------------------------------------------

export function validateSkillSelection(count: number): string | null {
  return count >= 1 ? null : 'Choose at least one skill.';
}
export function validateInterestSelection(count: number): string | null {
  return count >= 1 ? null : 'Choose at least one field you are interested in.';
}
export function validateNewSkillName(name: string): string | null {
  const n = name.trim();
  if (!n) return 'Enter a skill name.';
  if (n.length > 60) return 'Use at most 60 characters.';
  return null;
}

// ---- CV ---------------------------------------------------------------------------------------------

export const CV_MAX_BYTES = 5 * 1024 * 1024;
export const CV_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;
export type CvExt = keyof typeof CV_TYPES;

export function cvExtensionOf(name: string): CvExt | null {
  const ext = name.split('.').pop()?.toLowerCase();
  return ext === 'pdf' || ext === 'doc' || ext === 'docx' ? ext : null;
}

/** Cheap pre-checks on the picked file's metadata (before reading its bytes). */
export function validateCvMeta(file: { name: string; size: number | null }): string | null {
  if (!cvExtensionOf(file.name)) return 'Choose a PDF, DOC or DOCX file.';
  if (file.size !== null && file.size <= 0) return 'That file is empty.';
  if (file.size !== null && file.size > CV_MAX_BYTES) return 'The file is too large. The maximum size is 5 MB.';
  return null;
}

/** Identify the real file type from its first bytes (a renamed file is rejected). */
export function detectCvType(head: Uint8Array): CvExt | null {
  const startsWith = (sig: number[]) => sig.every((b, i) => head[i] === b);
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // %PDF-
  if (startsWith([0x50, 0x4b, 0x03, 0x04])) return 'docx'; // PK.. (zip container)
  if (startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'doc'; // OLE2
  return null;
}

// ---- PAN (format check only) --------------------------------------------------------------------------

export function validatePanInput(value: string): string | null {
  if (!value.trim()) return 'Enter your PAN.';
  if (!isValidPanFormat(value)) return 'This does not look like a PAN. It has 5 letters, 4 digits, then 1 letter.';
  return null;
}
export { normalisePan, isValidPanFormat };

// ---- about / availability ---------------------------------------------------------------------------------

export type AboutInput = { summary: string; experienceSummary: string; availability: string; visibility: ContentVisibility };
export type AboutField = 'summary' | 'experienceSummary' | 'availability';

export function validateAbout(input: AboutInput): Errors<AboutField> {
  const e: Errors<AboutField> = {};
  if (input.summary.length > 2000) e.summary = 'Use at most 2000 characters.';
  if (input.experienceSummary.length > 2000) e.experienceSummary = 'Use at most 2000 characters.';
  if (input.availability.length > 300) e.availability = 'Use at most 300 characters.';
  return e;
}

/** Visibility choices offered to freelancers. public is not offered: there are no logged-out pages. */
export const VISIBILITY_OPTIONS: { value: ContentVisibility; label: string; description: string }[] = [
  { value: 'private', label: 'Only me', description: 'Not shown to anyone else.' },
  { value: 'application_only', label: 'Companies I apply to', description: 'Shown only to a company when you apply to one of its jobs.' },
  { value: 'logged_in', label: 'Companies browsing profiles', description: 'Shown to signed-in companies.' },
];
export const VISIBILITY_LABEL: Record<ContentVisibility, string> = {
  private: 'Only me',
  application_only: 'Companies I apply to',
  logged_in: 'Companies browsing profiles',
  public: 'Public',
};

// ---- skill details ------------------------------------------------------------------------------------------------

export const SKILL_LEVELS: { value: SkillLevel; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];
export const MAX_SECTORS_PER_SKILL = 5;

export function validateSkillDetail(input: { years: string; sectorCount: number }): Errors<'years' | 'sectors'> {
  const e: Errors<'years' | 'sectors'> = {};
  const y = input.years.trim();
  if (y && (!/^\d{1,2}(\.\d)?$/.test(y) || Number(y) > 60)) e.years = 'Enter years as a number such as 2 or 1.5.';
  if (input.sectorCount > MAX_SECTORS_PER_SKILL) e.sectors = `Choose at most ${MAX_SECTORS_PER_SKILL} sectors.`;
  return e;
}

// ---- portfolio items ----------------------------------------------------------------------------------------------

export type PortfolioInput = {
  title: string;
  summary: string;
  contributionRole: string;
  problemBrief: string;
  deliverables: string;
  tools: string; // comma separated
  periodStart: string; // YYYY-MM or ''
  periodEnd: string; // YYYY-MM or ''
  outcome: string;
  outcomeConfirmed: boolean;
  isRedacted: boolean;
  publicUrl: string;
  visibility: ContentVisibility;
  skillIds: string[];
};
export type PortfolioField = keyof PortfolioInput;

export function parseTools(value: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value.split(',')) {
    const t = raw.trim();
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

export function validateHttpsUrl(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (v.length > 300) return 'Use at most 300 characters.';
  if (!/^https:\/\/[^\s/$.?#][^\s]*\.[^\s]{2,}$/i.test(v)) return 'Enter a full web address starting with https://';
  return null;
}

export function validatePortfolioItem(input: PortfolioInput, today: Date = new Date()): Errors<PortfolioField> {
  const e: Errors<PortfolioField> = {};
  const len = (v: string, max: number) => v.length > max;
  if (!input.title.trim()) e.title = 'Give the project a title.';
  else if (len(input.title.trim(), 120)) e.title = 'Use at most 120 characters.';
  if (!input.summary.trim()) e.summary = 'Add a short description.';
  else if (len(input.summary.trim(), 2000)) e.summary = 'Use at most 2000 characters.';
  if (!input.contributionRole.trim()) e.contributionRole = 'Say what your exact role and contribution were.';
  else if (len(input.contributionRole.trim(), 200)) e.contributionRole = 'Use at most 200 characters.';
  if (len(input.problemBrief, 2000)) e.problemBrief = 'Use at most 2000 characters.';
  if (len(input.deliverables, 2000)) e.deliverables = 'Use at most 2000 characters.';
  const tools = parseTools(input.tools);
  if (tools.length > 30) e.tools = 'List at most 30 tools.';
  else if (tools.some((t) => t.length > 60)) e.tools = 'Each tool name must be at most 60 characters.';
  const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  if (input.periodStart && !MONTH.test(input.periodStart)) e.periodStart = 'Enter the start as YYYY-MM (for example 2024-06).';
  else if (input.periodStart > thisMonth) e.periodStart = 'The start cannot be in the future.';
  if (input.periodEnd && !MONTH.test(input.periodEnd)) e.periodEnd = 'Enter the end as YYYY-MM.';
  else if (input.periodEnd && input.periodStart && !e.periodStart && input.periodEnd < input.periodStart) e.periodEnd = 'The end cannot be before the start.';
  else if (input.periodEnd > thisMonth) e.periodEnd = 'The end cannot be in the future.';
  if (len(input.outcome, 1000)) e.outcome = 'Use at most 1000 characters.';
  else if (input.outcome.trim() && !input.outcomeConfirmed) e.outcomeConfirmed = 'Tick the box to confirm you can substantiate this result, or remove it.';
  const url = validateHttpsUrl(input.publicUrl);
  if (url) e.publicUrl = url;
  return e;
}

// ---- portfolio media -------------------------------------------------------------------------------------------------

export const MEDIA_MAX_BYTES = 10 * 1024 * 1024;
export const MEDIA_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', pdf: 'application/pdf' } as const;
export type MediaExt = keyof typeof MEDIA_TYPES;
export const MAX_MEDIA_PER_ITEM = 6;

export function mediaExtensionOf(name: string): MediaExt | null {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'jpeg' || ext === 'jpg') return 'jpg';
  return ext === 'png' || ext === 'webp' || ext === 'pdf' ? ext : null;
}
export function validateMediaMeta(file: { name: string; size: number | null }): string | null {
  if (!mediaExtensionOf(file.name)) return 'Choose a PNG, JPG, WEBP image or a PDF.';
  if (file.size !== null && file.size <= 0) return 'That file is empty.';
  if (file.size !== null && file.size > MEDIA_MAX_BYTES) return 'The file is too large. The maximum size is 10 MB.';
  return null;
}
/** Identify the real type from the first bytes (a renamed file is rejected). */
export function detectMediaType(head: Uint8Array): MediaExt | null {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => head[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpg';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf';
  return null;
}

// ---- profile completeness (suggestions, never a competence score) ---------------------------------------------------

export type CompletenessFacts = {
  hasHeadline: boolean;
  hasSummary: boolean;
  hasExperienceOrNote: boolean;
  skillCount: number;
  skillsWithSectors: number;
  hasPortfolio: boolean;
  hasCv: boolean;
  profileShown: boolean;
};
export type Suggestion = { key: string; text: string; section: 'details' | 'about' | 'experience' | 'skill-details' | 'portfolio' | 'cv' };

/** Missing-field suggestions only. There is deliberately NO percentage, score or rating. */
export function profileSuggestions(f: CompletenessFacts): Suggestion[] {
  const s: Suggestion[] = [];
  if (!f.hasHeadline) s.push({ key: 'headline', text: 'Add a short professional headline.', section: 'details' });
  if (!f.hasSummary) s.push({ key: 'summary', text: 'Write a short About summary.', section: 'about' });
  if (!f.hasExperienceOrNote) s.push({ key: 'experience', text: 'Add your work experience, or say you have none yet.', section: 'experience' });
  if (f.skillCount > 0 && f.skillsWithSectors === 0) s.push({ key: 'sectors', text: 'Say which sectors you use your skills in.', section: 'skill-details' });
  if (!f.hasPortfolio) s.push({ key: 'portfolio', text: 'Add a project or work sample.', section: 'portfolio' });
  if (!f.hasCv) s.push({ key: 'cv', text: 'Upload a CV.', section: 'cv' });
  if (!f.profileShown) s.push({ key: 'visibility', text: 'Choose who can see your profile in About.', section: 'about' });
  return s;
}