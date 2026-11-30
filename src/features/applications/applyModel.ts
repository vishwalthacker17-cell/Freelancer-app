// Pure models for the freelancer side of applying: the pre-submit preview ("what will be
// sent"), saved jobs, Job Offers (own applications) and job reports. No I/O: tested in Node.
// Everything shown here is the freelancer's OWN data, so the preview can be honest about
// exactly what the company will receive and what it will not.
import { COMPANY_BADGE_TEXT } from '../discovery/jobFilters.ts';
import { formatPay, jobCardFrom, type ExperienceLevel, type JobCard, type JobType, type PayStructure, type PayType } from '../job-posting/jobModel.ts';

export type Badge = { label: string; tone: 'success' | 'warning' | 'info' | 'neutral' };
export type ApplicationStatus = 'applied' | 'viewed' | 'shortlisted' | 'rejected' | 'hired';
export const STATUS_LABEL: Record<ApplicationStatus, string> = { applied: 'Applied', viewed: 'Viewed', shortlisted: 'Shortlisted', rejected: 'Rejected', hired: 'Hired' };
export const STATUS_TONE: Record<ApplicationStatus, 'neutral' | 'info' | 'success' | 'danger'> = { applied: 'neutral', viewed: 'info', shortlisted: 'success', rejected: 'danger', hired: 'success' };
const STATUSES = Object.keys(STATUS_LABEL) as ApplicationStatus[];

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const sn = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === 'string');
const badge = (v: unknown): Badge => COMPANY_BADGE_TEXT[s(v)] ?? COMPANY_BADGE_TEXT.not_verified!;

// ---- apply preview ------------------------------------------------------------------------------------------------

export type Blocker = { code: string; message: string };
export type SentSummary = {
  name: string; headline: string; city: string; summary: string; skills: string[]; experience: string[]; portfolio: { title: string; files: number }[]; phone: string;
};
export type ApplicationPreview = {
  eligible: boolean; blockers: Blocker[]; job: { id: string; title: string; state: string; companyName: string };
  cv: { name: string; uploadedAt: string; sizeBytes: number } | null; sent: SentSummary | null; noteMax: number;
  verification: { required: boolean; state: string; satisfied: boolean };
};

export function parseApplicationPreview(raw: unknown): ApplicationPreview | null {
  const r = o(raw);
  const j = o(r.job);
  if (typeof j.id !== 'string') return null;
  const cv = o(r.cv);
  const snap = r.snapshot === null || r.snapshot === undefined ? null : o(r.snapshot);
  const v = o(r.verification);
  return {
    eligible: r.eligible === true,
    blockers: arr(r.blockers).map((x) => ({ code: s(o(x).code), message: s(o(x).message) })).filter((b) => b.code),
    job: { id: j.id, title: s(j.title), state: s(j.state), companyName: s(j.company_name) || 'the company' },
    cv: sn(cv.id) ? { name: s(cv.original_name) || 'CV', uploadedAt: s(cv.uploaded_at), sizeBytes: n(cv.size_bytes) ?? 0 } : null,
    sent: snap
      ? {
          name: s(snap.display_name), headline: s(snap.headline), city: s(snap.city), summary: s(snap.summary),
          skills: arr(snap.skills).map((x) => s(o(x).name)).filter(Boolean),
          experience: arr(snap.experience).map((x) => s(o(x).title)).filter(Boolean),
          portfolio: arr(snap.portfolio).map((x) => ({ title: s(o(x).title), files: arr(o(x).media_ids).length })).filter((p) => p.title),
          phone: s(o(snap.contact).phone),
        }
      : null,
    noteMax: n(r.note_max) ?? 1000,
    verification: { required: v.required === true, state: s(v.state) || 'not_started', satisfied: v.satisfied === true },
  };
}

/** Where to send someone whose application is blocked, so every blocker has a clear next step. */
export function blockerAction(code: string): { label: string; route: string } | null {
  switch (code) {
    case 'verification_required': return { label: 'Go to PAN verification', route: '/freelancer/accounts/profile/verification' };
    case 'cv_required': return { label: 'Add a CV', route: '/freelancer/accounts/profile/cv' };
    case 'profile_incomplete': return { label: 'Finish your profile', route: '/freelancer/accounts/profile' };
    default: return null;
  }
}

export const NOTE_MAX = 1000;
export function validateNote(note: string): string | null {
  return note.trim().length > NOTE_MAX ? `Use at most ${NOTE_MAX} characters.` : null;
}

/** The plain-language list of what the company receives, and what it never receives. */
export function receivesLines(p: ApplicationPreview): { receives: string[]; never: string[] } {
  const sent = p.sent;
  const receives: string[] = [];
  if (sent) {
    receives.push(`Your name${sent.headline ? ' and headline' : ''}: ${[sent.name, sent.headline].filter(Boolean).join(' · ')}`);
    if (sent.city) receives.push(`Your city: ${sent.city}`);
    receives.push(`Your skills: ${sent.skills.length ? sent.skills.join(', ') : 'Not provided'}`);
    receives.push(`Work experience entries: ${sent.experience.length ? sent.experience.join(', ') : 'Not provided'}`);
    receives.push(`Portfolio items: ${sent.portfolio.length ? sent.portfolio.map((x) => `${x.title}${x.files ? ` (${x.files} file${x.files === 1 ? '' : 's'})` : ''}`).join(', ') : 'Not provided'}`);
    receives.push(`Your phone number: ${sent.phone || 'Not provided'}`);
  }
  if (p.cv) receives.push(`Your CV: ${p.cv.name}`);
  return {
    receives,
    never: ['Your PAN or any verification details', 'Your age', 'Your account email', 'Portfolio and experience items you marked private'],
  };
}

// ---- saved jobs -------------------------------------------------------------------------------------------------------

export type Availability = 'open' | 'expired' | 'closed' | 'filled' | 'draft';
export const AVAILABILITY_LABEL: Record<Availability, string> = { open: 'Open', expired: 'Expired: deadline passed', closed: 'Closed', filled: 'Filled', draft: 'Not available' };
export type SavedJob = { id: string; card: JobCard; badge: Badge; availability: Availability; applied: boolean; savedAt: string };
export type SavedList = { total: number; items: SavedJob[]; hasMore: boolean };

export function parseSavedList(raw: unknown): SavedList | null {
  const r = o(raw);
  if (!Array.isArray(r.items)) return null;
  const items: SavedJob[] = r.items.flatMap((x) => {
    const k = o(x);
    const id = sn(k.id);
    const title = sn(k.title);
    if (!id || !title) return [];
    const av = s(k.availability) as Availability;
    const deadline = sn(k.deadline_at);
    return [{
      id, badge: badge(k.company_badge), availability: av in AVAILABILITY_LABEL ? av : 'draft', applied: k.applied === true, savedAt: s(k.saved_at),
      card: jobCardFrom({
        title, company: s(k.company_name) || 'Company', payType: sn(k.pay_type) as PayType | null, payStructure: sn(k.pay_structure) as PayStructure | null,
        payMinPaise: n(k.pay_min_paise), payMaxPaise: n(k.pay_max_paise), city: sn(k.city), isRemote: k.is_remote === true, jobType: sn(k.job_type) as JobType | null,
        experienceLevel: sn(k.experience_level) as ExperienceLevel | null,
        deadlineDate: deadline ? new Date(new Date(deadline).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : '', requiredSkillNames: strs(k.skills),
      }),
    }];
  });
  return { total: n(r.total) ?? items.length, items, hasMore: r.has_more === true };
}

// ---- Job Offers ---------------------------------------------------------------------------------------------------------

export type OfferRow = {
  id: string; status: ApplicationStatus; appliedAt: string; viewedAt: string | null; jobId: string; jobTitle: string; jobOpen: boolean; companyName: string;
  badge: Badge; lastReason: string; projectId: string | null;
};
export type OfferList = { total: number; items: OfferRow[]; hasMore: boolean };

export function parseOfferList(raw: unknown): OfferList | null {
  const r = o(raw);
  if (!Array.isArray(r.items)) return null;
  const items: OfferRow[] = r.items.flatMap((x) => {
    const k = o(x);
    const st = s(k.status) as ApplicationStatus;
    if (typeof k.id !== 'string' || !STATUSES.includes(st)) return [];
    return [{
      id: k.id, status: st, appliedAt: s(k.applied_at), viewedAt: sn(k.viewed_at), jobId: s(k.job_id), jobTitle: s(k.job_title), jobOpen: k.job_open === true,
      companyName: s(k.company_name) || 'Company', badge: badge(k.company_badge), lastReason: s(k.last_reason), projectId: sn(k.project_id),
    }];
  });
  return { total: n(r.total) ?? items.length, items, hasMore: r.has_more === true };
}

export type OfferDetail = {
  id: string; status: ApplicationStatus; note: string; appliedAt: string; projectId: string | null;
  job: { id: string; title: string; accepting: boolean }; company: { id: string; name: string; badge: Badge };
  cv: { name: string; uploadedAt: string }; history: { from: string | null; to: string; reason: string; at: string }[];
  sent: { headline: string; city: string; skills: string[]; experience: string[]; portfolio: string[]; phoneShared: boolean };
};

export function parseOfferDetail(raw: unknown): OfferDetail | null {
  const r = o(raw);
  const a = o(r.application);
  const st = s(a.status) as ApplicationStatus;
  if (typeof a.id !== 'string' || !STATUSES.includes(st)) return null;
  const j = o(r.job);
  const c = o(r.company);
  const cv = o(r.cv);
  const sent = o(r.sent);
  return {
    id: a.id, status: st, note: s(a.note), appliedAt: s(a.applied_at), projectId: sn(a.project_id),
    job: { id: s(j.id), title: s(j.title), accepting: j.accepting === true }, company: { id: s(c.id), name: s(c.name) || 'Company', badge: badge(c.badge) },
    cv: { name: s(cv.original_name) || 'CV', uploadedAt: s(cv.uploaded_at) },
    history: arr(r.history).map((x) => ({ from: sn(o(x).from), to: s(o(x).to), reason: s(o(x).reason), at: s(o(x).at) })),
    sent: { headline: s(sent.headline), city: s(sent.city), skills: strs(sent.skills), experience: strs(sent.experience), portfolio: strs(sent.portfolio), phoneShared: sent.phone_shared === true },
  };
}

export { formatPay };

/** Hired applications that have a workroom, newest first (usability test, Prompt 32: projects were hard to find). */
export function projectsFromOffers(items: OfferRow[]): { projectId: string; jobTitle: string; companyName: string }[] {
  return items.flatMap((x) => (x.status === 'hired' && x.projectId ? [{ projectId: x.projectId, jobTitle: x.jobTitle || 'Project', companyName: x.companyName }] : []));
}
