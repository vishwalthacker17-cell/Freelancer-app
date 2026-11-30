// Pure types, tolerant parser and evidence builder for the employer-facing
// applicant detail (server function `get_applicant_detail`). No I/O, so it is
// unit-tested in Node.
//
// Evidence, not ratings: every line states a FACT in neutral words (for example
// "Required skill present in profile" or "Not provided"). There is deliberately no
// score, rank, percentage, fit label or generated claim anywhere in this module.
// Everything about the candidate is freelancer supplied and not verified.

export type ApplicationStatusName = 'applied' | 'viewed' | 'shortlisted' | 'rejected' | 'hired';

export type JobSkill = { skillId: string; name: string; requirement: 'required' | 'preferred'; category: string | null };
export type CandidateSkill = { skillId: string; name: string; pending: boolean; level: string | null; years: number | null; sectors: string[]; category: string | null };
export type CandidateExperience = { title: string; organisation: string; start: string; end: string; isCurrent: boolean; description: string; responsibilities: string; outcomes: string };
export type MediaRef = { id: string; kind: 'image' | 'document'; mimeType: string; /** internal: used only to sign a short-lived link, never displayed */ ref: string | null };
export type CandidatePortfolio = {
  id: string; title: string; summary: string; contributionRole: string; problemBrief: string; deliverables: string; tools: string[];
  outcome: string; publicUrl: string; isRedacted: boolean; periodStart: string; periodEnd: string; skills: string[]; media: MediaRef[];
};

export type ApplicantDetail = {
  application: { id: string; status: ApplicationStatusName; note: string; appliedAt: string; viewedAt: string | null; decidedAt: string | null; projectId: string | null };
  actions: { canShortlist: boolean; canReject: boolean; canHire: boolean };
  job: { id: string; title: string; state: string; city: string; isRemote: boolean; openings: number; hiresCount: number; skills: JobSkill[] };
  candidate: {
    displayName: string; headline: string; summary: string; city: string; employmentStatus: string; experienceSummary: string; availability: string;
    skills: CandidateSkill[]; experience: CandidateExperience[]; portfolio: CandidatePortfolio[]; contactPhone: string;
  };
  cv: { id: string; fileName: string; mimeType: string; sizeBytes: number; uploadedAt: string; ref: string | null };
  history: { from: string | null; to: string; reason: string; at: string }[];
};

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === 'string');
const month = (v: unknown): string => s(v).slice(0, 7);
const STATUSES: ApplicationStatusName[] = ['applied', 'viewed', 'shortlisted', 'rejected', 'hired'];

/** Returns null for anything that is not a well-formed detail (never throws on junk). */
export function parseApplicantDetail(raw: unknown): ApplicantDetail | null {
  const r = o(raw);
  const a = o(r.application);
  const status = s(a.status) as ApplicationStatusName;
  if (typeof a.id !== 'string' || !STATUSES.includes(status)) return null;
  const act = o(r.actions);
  const j = o(r.job);
  const c = o(r.candidate);
  const cv = o(r.cv);
  return {
    application: { id: a.id, status, note: s(a.note), appliedAt: s(a.applied_at), viewedAt: s(a.viewed_at) || null, decidedAt: s(a.decided_at) || null, projectId: s(a.project_id) || null },
    actions: { canShortlist: act.can_shortlist === true, canReject: act.can_reject === true, canHire: act.can_hire === true },
    job: {
      id: s(j.id), title: s(j.title), state: s(j.state), city: s(j.city), isRemote: j.is_remote === true, openings: n(j.openings) ?? 1, hiresCount: n(j.hires_count) ?? 0,
      skills: arr(j.skills).map((x) => {
        const k = o(x);
        return { skillId: s(k.skill_id), name: s(k.name), requirement: k.requirement === 'preferred' ? ('preferred' as const) : ('required' as const), category: s(k.category) || null };
      }),
    },
    candidate: {
      displayName: s(c.display_name), headline: s(c.headline), summary: s(c.summary), city: s(c.city), employmentStatus: s(c.employment_status),
      experienceSummary: s(c.experience_summary) === 'No work experience yet' ? '' : s(c.experience_summary), availability: s(c.availability_note),
      skills: arr(c.skills).map((x) => {
        const k = o(x);
        return { skillId: s(k.skill_id), name: s(k.name), pending: k.status === 'pending', level: s(k.level) || null, years: n(k.years), sectors: strs(k.sectors), category: s(k.category) || null };
      }),
      experience: arr(c.experience).map((x) => {
        const e = o(x);
        return { title: s(e.title), organisation: s(e.organisation_label), start: month(e.start_date), end: month(e.end_date), isCurrent: e.is_current === true, description: s(e.description), responsibilities: s(e.responsibilities), outcomes: s(e.outcomes) };
      }),
      portfolio: arr(c.portfolio).map((x) => {
        const p = o(x);
        return {
          id: s(p.id), title: s(p.title), summary: s(p.summary), contributionRole: s(p.contribution_role), problemBrief: s(p.problem_brief), deliverables: s(p.deliverables_text),
          tools: strs(p.tools), outcome: s(p.outcome), publicUrl: s(p.public_url), isRedacted: p.is_redacted === true, periodStart: month(p.period_start), periodEnd: month(p.period_end),
          skills: strs(p.skills),
          media: arr(p.media).map((m) => {
            const mm = o(m);
            return { id: s(mm.id), kind: mm.kind === 'document' ? ('document' as const) : ('image' as const), mimeType: s(mm.mime_type), ref: s(mm.ref) || null };
          }),
        };
      }),
      contactPhone: s(o(c.contact).phone),
    },
    cv: { id: s(cv.id), fileName: s(cv.original_name), mimeType: s(cv.mime_type), sizeBytes: n(cv.size_bytes) ?? 0, uploadedAt: s(cv.uploaded_at), ref: s(cv.ref) || null },
    history: arr(r.history).map((x) => {
      const h = o(x);
      return { from: s(h.from) || null, to: s(h.to), reason: s(h.reason), at: s(h.at) };
    }),
  };
}

// ---- labels -----------------------------------------------------------------------------------------------------------

export const STATUS_LABEL: Record<ApplicationStatusName, string> = { applied: 'Applied', viewed: 'Viewed', shortlisted: 'Shortlisted', rejected: 'Rejected', hired: 'Hired' };
export const NOT_PROVIDED = 'Not provided';
export const orNotProvided = (v: string | null | undefined): string => (v && v.trim() ? v : NOT_PROVIDED);
export const UNCATEGORISED = 'Other';

// ---- evidence ----------------------------------------------------------------------------------------------------------

export type SkillEvidence = {
  name: string;
  requirement: 'required' | 'preferred';
  category: string;
  present: boolean;
  /** Neutral, factual label. Never a rating. */
  label: string;
  detail: string;
  portfolioTitles: string[];
};

const sameSkill = (a: { skillId: string; name: string }, b: { skillId: string; name: string }) =>
  (a.skillId && b.skillId && a.skillId === b.skillId) || a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/** One factual line per skill the job asked for. Order: required first, then preferred, as in the job. */
export function buildSkillEvidence(d: ApplicantDetail): SkillEvidence[] {
  return d.job.skills
    .slice()
    .sort((x, y) => (x.requirement === y.requirement ? x.name.localeCompare(y.name) : x.requirement === 'required' ? -1 : 1))
    .map((js) => {
      const has = d.candidate.skills.find((cs) => sameSkill(cs, js));
      const req = js.requirement === 'required' ? 'Required' : 'Preferred';
      const portfolioTitles = d.candidate.portfolio.filter((p) => p.skills.some((n2) => n2.trim().toLowerCase() === js.name.trim().toLowerCase())).map((p) => p.title);
      const bits: string[] = [];
      if (has) {
        bits.push(has.level ? `Level: ${has.level} (self-assessed)` : `Level: ${NOT_PROVIDED}`);
        bits.push(has.years !== null ? `Years: ${has.years}` : `Years: ${NOT_PROVIDED}`);
        bits.push(has.sectors.length ? `Used in: ${has.sectors.join(', ')}` : `Sectors: ${NOT_PROVIDED}`);
        if (has.pending) bits.push('Added by the freelancer; not yet reviewed');
      }
      return {
        name: js.name,
        requirement: js.requirement,
        category: js.category ?? UNCATEGORISED,
        present: Boolean(has),
        label: has ? `${req} skill present in profile` : `${req} skill ${NOT_PROVIDED.toLowerCase()} in profile`,
        detail: has ? bits.join(' · ') : NOT_PROVIDED,
        portfolioTitles,
      };
    });
}

/** Plain facts about the submission; no judgement about what they mean. */
export function buildFacts(d: ApplicantDetail): { label: string; value: string }[] {
  const jobPlace = d.job.isRemote ? (d.job.city ? `${d.job.city} or remote` : 'Remote') : orNotProvided(d.job.city);
  return [
    { label: 'Portfolio items supplied', value: d.candidate.portfolio.length ? String(d.candidate.portfolio.length) : NOT_PROVIDED },
    { label: 'Experience entries supplied', value: d.candidate.experience.length ? String(d.candidate.experience.length) : NOT_PROVIDED },
    { label: 'Skills listed in profile', value: d.candidate.skills.length ? String(d.candidate.skills.length) : NOT_PROVIDED },
    { label: 'Candidate location', value: orNotProvided(d.candidate.city) },
    { label: 'Job location', value: jobPlace },
    { label: 'Availability', value: orNotProvided(d.candidate.availability) },
  ];
}

/** Candidate skills grouped by category; skills the job asked for come first. */
export function groupSkills(d: ApplicantDetail): { relevant: Map<string, CandidateSkill[]>; other: Map<string, CandidateSkill[]> } {
  const relevant = new Map<string, CandidateSkill[]>();
  const other = new Map<string, CandidateSkill[]>();
  for (const cs of d.candidate.skills) {
    const isRelevant = d.job.skills.some((js) => sameSkill(cs, js));
    const target = isRelevant ? relevant : other;
    const key = cs.category ?? UNCATEGORISED;
    target.set(key, [...(target.get(key) ?? []), cs]);
  }
  return { relevant, other };
}

// ---- list ---------------------------------------------------------------------------------------------------------------

export type ApplicantRow = {
  applicationId: string; status: ApplicationStatusName; appliedAt: string; displayName: string; headline: string; city: string;
  experienceSummary: string; experienceCount: number; latestRole: string; portfolioCount: number; relevantSkills: string[]; skillCount: number;
};
export type StatusCounts = Record<ApplicationStatusName | 'all', number>;
export type ApplicantList = {
  job: { id: string; title: string; state: string; deadlineAt: string; openings: number; hiresCount: number };
  total: number; counts: StatusCounts; items: ApplicantRow[]; hasMore: boolean;
};

/** One factual line about experience. Never a rating. */
export function experienceLine(r: Pick<ApplicantRow, 'experienceSummary' | 'experienceCount' | 'latestRole'>): string {
  if (r.experienceSummary) return r.experienceSummary.length > 140 ? `${r.experienceSummary.slice(0, 137)}...` : r.experienceSummary;
  if (r.experienceCount > 0) return `${r.experienceCount} ${r.experienceCount === 1 ? 'role' : 'roles'} listed${r.latestRole ? ` · latest: ${r.latestRole}` : ''}`;
  return `Experience: ${NOT_PROVIDED}`;
}
export const portfolioLine = (count: number): string => (count > 0 ? `${count} work ${count === 1 ? 'sample' : 'samples'} shared` : 'No work samples shared');

export function parseApplicantList(raw: unknown): ApplicantList | null {
  const r = o(raw);
  const j = o(r.job);
  if (typeof j.id !== 'string') return null;
  return {
    job: { id: j.id, title: s(j.title), state: s(j.state), deadlineAt: s(j.deadline_at), openings: n(j.openings) ?? 1, hiresCount: n(j.hires_count) ?? 0 },
    total: n(r.total) ?? 0,
    counts: {
      all: n(o(r.status_counts).all) ?? 0, applied: n(o(r.status_counts).applied) ?? 0, viewed: n(o(r.status_counts).viewed) ?? 0,
      shortlisted: n(o(r.status_counts).shortlisted) ?? 0, rejected: n(o(r.status_counts).rejected) ?? 0, hired: n(o(r.status_counts).hired) ?? 0,
    },
    hasMore: r.has_more === true,
    items: arr(r.items).flatMap((x) => {
      const k = o(x);
      const st = s(k.status) as ApplicationStatusName;
      if (typeof k.application_id !== 'string' || !STATUSES.includes(st)) return [];
      return [{
        applicationId: k.application_id, status: st, appliedAt: s(k.applied_at), displayName: s(k.display_name), headline: s(k.headline), city: s(k.city),
        experienceSummary: s(k.experience_summary), experienceCount: n(k.experience_count) ?? 0, latestRole: s(k.latest_role),
        portfolioCount: n(k.portfolio_count) ?? 0, relevantSkills: arr(k.relevant_skills).filter((x): x is string => typeof x === 'string'), skillCount: n(k.skill_count) ?? 0,
      }];
    }),
  };
}
