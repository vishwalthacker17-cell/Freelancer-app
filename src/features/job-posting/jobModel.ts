// Pure job model for company job management: form <-> payload <-> saved record,
// validation (mirrors the database's rules; the database stays the real boundary),
// the shared job-card shape, and tolerant parsers for the management functions.
// No I/O, so it is unit-tested in Node.

export type JobState = 'draft' | 'open' | 'closed' | 'filled';
export type JobType = 'full_time' | 'part_time' | 'one_time_project';
export type ExperienceLevel = 'fresher' | 'years_1_3' | 'years_3_plus';
export type PayType = 'per_project' | 'per_hour' | 'per_month';
export type PayStructure = 'fixed' | 'range';

export const JOB_TYPE_OPTIONS: { value: JobType; label: string }[] = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'one_time_project', label: 'One-time project' },
];
export const EXPERIENCE_OPTIONS: { value: ExperienceLevel; label: string }[] = [
  { value: 'fresher', label: 'Fresher' },
  { value: 'years_1_3', label: '1–3 years' },
  { value: 'years_3_plus', label: '3+ years' },
];
export const PAY_TYPE_OPTIONS: { value: PayType; label: string }[] = [
  { value: 'per_project', label: 'Per project' },
  { value: 'per_hour', label: 'Per hour' },
  { value: 'per_month', label: 'Per month' },
];
export const PAY_BASIS: Record<PayType, string> = { per_project: 'per project', per_hour: 'per hour', per_month: 'per month' };
export const STATE_LABEL: Record<JobState, string> = { draft: 'Draft', open: 'Open', closed: 'Closed', filled: 'Filled' };
const label = <T extends string>(opts: { value: T; label: string }[], v: T | null) => opts.find((o) => o.value === v)?.label ?? 'Not provided';
export const jobTypeLabel = (v: JobType | null) => label(JOB_TYPE_OPTIONS, v);
export const experienceLabel = (v: ExperienceLevel | null) => label(EXPERIENCE_OPTIONS, v);

// ---- money ------------------------------------------------------------------------------------------------------------

export const MAX_RUPEES = 100_000_000; // 10 crore: a sanity cap, far below any overflow

/** "5,000" / "5000.50" -> integer paise. null when not a positive amount with at most 2 decimals. */
export function rupeesToPaise(input: string): number | null {
  const v = input.replace(/[,\s₹]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(v)) return null;
  const [whole, frac = ''] = v.split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return paise > 0 && paise <= MAX_RUPEES * 100 ? paise : null;
}
export function paiseToRupees(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return '';
  const whole = Math.floor(p / 100);
  const frac = p % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}
const inr = (p: number) => `₹${(p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export type PayFields = { payType: PayType | null; payStructure: PayStructure | null; payMinPaise: number | null; payMaxPaise: number | null };
/** Always shows the basis; never invents a number. */
export function formatPay(p: PayFields): string {
  if (p.payMinPaise === null || p.payType === null) return 'Pay: Not provided';
  const amount = p.payStructure === 'range' && p.payMaxPaise !== null ? `${inr(p.payMinPaise)}–${inr(p.payMaxPaise)}` : inr(p.payMinPaise);
  return `${amount} ${PAY_BASIS[p.payType]}`;
}

// ---- dates ------------------------------------------------------------------------------------------------------------

/** `YYYY-MM-DD` (a real calendar date) -> end of that day in India time as an ISO timestamp. */
export function deadlineToIso(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return null;
  return `${date}T23:59:00+05:30`;
}
/** ISO timestamp -> the India-time calendar date it falls on. */
export function isoToDeadlineDate(iso: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  return new Date(t + 5.5 * 3600_000).toISOString().slice(0, 10);
}
export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

// ---- form -------------------------------------------------------------------------------------------------------------

export type JobForm = {
  title: string;
  description: string;
  deliverables: string;
  acceptanceCriteria: string;
  tools: string; // comma separated
  revisionPolicy: string;
  industryId: number | null;
  roleId: number | null;
  requiredSkillIds: string[];
  preferredSkillIds: string[];
  experienceLevel: ExperienceLevel | null;
  jobType: JobType | null;
  payType: PayType | null;
  payStructure: PayStructure;
  payMin: string; // rupees
  payMax: string; // rupees
  location: 'city' | 'remote';
  city: string;
  deadline: string; // YYYY-MM-DD
  startDate: string; // YYYY-MM-DD or ''
  duration: string;
  workingHours: string;
  openings: string;
};
export type JobField = keyof JobForm | 'pay' | 'skills';

export const EMPTY_JOB: JobForm = {
  title: '', description: '', deliverables: '', acceptanceCriteria: '', tools: '', revisionPolicy: '', industryId: null, roleId: null,
  requiredSkillIds: [], preferredSkillIds: [], experienceLevel: null, jobType: null, payType: null, payStructure: 'range', payMin: '', payMax: '',
  location: 'city', city: '', deadline: '', startDate: '', duration: '', workingHours: '', openings: '1',
};

export const STEPS = ['work', 'deliverables', 'skills', 'pay', 'where', 'preview'] as const;
export type StepName = (typeof STEPS)[number];
export const STEP_LABEL: Record<StepName, string> = {
  work: 'The work', deliverables: 'Deliverables', skills: 'Skills and field', pay: 'Pay and type', where: 'When and where', preview: 'Preview and publish',
};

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

type Errors = Partial<Record<JobField, string>>;

/**
 * Field-level validation for one step. `today` is injectable for tests. A step's
 * required fields are the PRD's; optional fields only produce errors when filled in wrongly.
 */
export function validateStep(step: StepName, f: JobForm, today: Date = new Date()): Errors {
  const e: Errors = {};
  if (step === 'work') {
    const t = f.title.trim();
    if (t.length < 5) e.title = 'Give the job a title of at least 5 characters.';
    else if (t.length > 120) e.title = 'Use at most 120 characters.';
    const d = f.description.trim();
    if (d.length < 50) e.description = 'Describe the work in at least 50 characters.';
    else if (d.length > 8000) e.description = 'Use at most 8000 characters.';
  }
  if (step === 'deliverables') {
    const d = f.deliverables.trim();
    if (d.length < 10) e.deliverables = 'Say what will be delivered (at least 10 characters).';
    else if (d.length > 4000) e.deliverables = 'Use at most 4000 characters.';
    if (f.acceptanceCriteria.length > 4000) e.acceptanceCriteria = 'Use at most 4000 characters.';
    if (f.revisionPolicy.length > 500) e.revisionPolicy = 'Use at most 500 characters.';
    const tools = parseTools(f.tools);
    if (tools.length > 30) e.tools = 'List at most 30 tools.';
    else if (tools.some((t) => t.length > 60)) e.tools = 'Each tool name must be at most 60 characters.';
  }
  if (step === 'skills') {
    if (f.industryId === null) e.industryId = 'Choose an industry.';
    if (f.roleId === null) e.roleId = f.industryId === null ? 'Choose an industry first.' : 'Choose a role.';
    if (f.requiredSkillIds.length === 0) e.skills = 'Choose at least one required skill from the list.';
    else if (f.requiredSkillIds.some((id) => f.preferredSkillIds.includes(id))) e.skills = 'A skill cannot be both required and preferred.';
    else if (f.requiredSkillIds.length + f.preferredSkillIds.length > 20) e.skills = 'Choose at most 20 skills in total.';
    if (f.experienceLevel === null) e.experienceLevel = 'Choose an experience level.';
  }
  if (step === 'pay') {
    if (f.jobType === null) e.jobType = 'Choose a job type.';
    if (f.payType === null) e.payType = 'Choose how the pay is counted.';
    const min = rupeesToPaise(f.payMin);
    if (f.payMin.trim() === '') e.pay = 'Enter a pay amount in ₹.';
    else if (min === null) e.pay = 'Enter a pay amount in ₹ greater than zero (for example 5000 or 5000.50).';
    else if (f.payStructure === 'range') {
      const max = rupeesToPaise(f.payMax);
      if (f.payMax.trim() === '') e.pay = 'Enter the highest pay, or switch to a single amount.';
      else if (max === null) e.pay = 'Enter the highest pay in ₹ (greater than zero).';
      else if (max < min) e.pay = 'The highest pay must not be lower than the lowest pay.';
    }
  }
  if (step === 'where') {
    if (f.location === 'city') {
      const c = f.city.trim();
      if (!c) e.city = 'Enter a city, or choose Remote.';
      else if (c.length > 80) e.city = 'Use at most 80 characters.';
    }
    if (f.deadline.trim() === '') e.deadline = 'Set the last date to apply (YYYY-MM-DD).';
    else if (!isValidDate(f.deadline.trim())) e.deadline = 'Enter the date as YYYY-MM-DD, for example 2026-12-31.';
    else if (new Date(deadlineToIso(f.deadline.trim()) ?? 0).getTime() <= today.getTime()) e.deadline = 'The deadline must be in the future.';
    if (f.startDate.trim() && !isValidDate(f.startDate.trim())) e.startDate = 'Enter the start date as YYYY-MM-DD.';
    else if (f.startDate.trim() && isValidDate(f.deadline.trim()) && f.startDate.trim() < f.deadline.trim()) e.startDate = 'The start date should not be before the application deadline.';
    if (f.duration.length > 120) e.duration = 'Use at most 120 characters.';
    if (f.workingHours.length > 200) e.workingHours = 'Use at most 200 characters.';
    if (f.openings.trim() && !/^[1-9]\d{0,2}$/.test(f.openings.trim())) e.openings = 'Enter a whole number of 1 or more.';
  }
  return e;
}

export const validateAll = (f: JobForm, today?: Date): Errors => STEPS.slice(0, 5).reduce<Errors>((acc, s) => ({ ...acc, ...validateStep(s, f, today) }), {});

/** Which step a field belongs to (to send the user back to it). */
export function stepOfField(field: JobField): StepName {
  switch (field) {
    case 'title': case 'description': return 'work';
    case 'deliverables': case 'acceptanceCriteria': case 'tools': case 'revisionPolicy': return 'deliverables';
    case 'industryId': case 'roleId': case 'requiredSkillIds': case 'preferredSkillIds': case 'skills': case 'experienceLevel': return 'skills';
    case 'jobType': case 'payType': case 'payStructure': case 'payMin': case 'payMax': case 'pay': return 'pay';
    default: return 'where';
  }
}

/**
 * The database payload for the fields that are filled in AND valid. Empty or invalid
 * fields are left out (so "save draft" never sends garbage, and never wipes saved data).
 */
export function toDraftPayload(f: JobForm): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const t = f.title.trim();
  if (t.length >= 5) p.title = t;
  if (f.description.trim()) p.description = f.description.trim();
  if (f.deliverables.trim()) p.deliverables = f.deliverables.trim();
  p.acceptance_criteria = f.acceptanceCriteria.trim() || null;
  p.revision_policy = f.revisionPolicy.trim() || null;
  p.tools = parseTools(f.tools);
  if (f.industryId !== null) p.industry_id = f.industryId;
  if (f.roleId !== null) p.role_id = f.roleId;
  if (f.experienceLevel) p.experience_level = f.experienceLevel;
  if (f.jobType) p.job_type = f.jobType;
  if (f.payType) p.pay_type = f.payType;
  const min = rupeesToPaise(f.payMin);
  const max = rupeesToPaise(f.payMax);
  if (min !== null) {
    p.pay_structure = f.payStructure === 'range' && max !== null && max >= min ? 'range' : 'fixed';
    p.pay_min_paise = min;
    p.pay_max_paise = f.payStructure === 'range' && max !== null && max >= min ? max : null;
  }
  if (f.location === 'remote') {
    p.is_remote = true;
    p.city = null;
  } else {
    p.is_remote = false;
    p.city = f.city.trim() || null;
  }
  const dl = deadlineToIso(f.deadline.trim());
  if (dl) p.deadline_at = dl;
  p.start_date = isValidDate(f.startDate.trim()) ? f.startDate.trim() : null;
  p.duration_text = f.duration.trim() || null;
  p.working_hours_text = f.workingHours.trim() || null;
  if (/^[1-9]\d{0,2}$/.test(f.openings.trim())) p.openings = Number(f.openings.trim());
  return p;
}

// ---- saved record ---------------------------------------------------------------------------------------------------------

export type JobSkillRef = { skillId: string; name: string; requirement: 'required' | 'preferred'; category: string | null };
export type RevisionEntry = { revisionNo: number; reason: string; at: string; changes: Record<string, { from: unknown; to: unknown }> };
export type IssueEntry = { field: string; message: string };
export type MyJob = {
  id: string; state: JobState; title: string; description: string; deliverables: string; acceptanceCriteria: string;
  industryId: number | null; roleId: number | null; experienceLevel: ExperienceLevel | null; jobType: JobType | null;
  payType: PayType | null; payStructure: PayStructure | null; payMinPaise: number | null; payMaxPaise: number | null;
  city: string | null; isRemote: boolean; deadlineAt: string | null; startDate: string | null; duration: string; workingHours: string;
  tools: string[]; revisionPolicy: string; openings: number; hiresCount: number; publishedAt: string | null; createdAt: string;
  companyName: string; skills: JobSkillRef[]; applicationCount: number; termsLocked: boolean; acceptingApplications: boolean;
  canPublish: boolean; issues: IssueEntry[]; revisions: RevisionEntry[];
};

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const sn = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const STATES: JobState[] = ['draft', 'open', 'closed', 'filled'];

export function parseMyJob(raw: unknown): MyJob | null {
  const r = o(raw);
  const j = o(r.job);
  const state = s(j.state) as JobState;
  if (typeof j.id !== 'string' || !STATES.includes(state)) return null;
  return {
    id: j.id, state, title: s(j.title), description: s(j.description), deliverables: s(j.deliverables), acceptanceCriteria: s(j.acceptance_criteria),
    industryId: n(j.industry_id), roleId: n(j.role_id), experienceLevel: sn(j.experience_level) as ExperienceLevel | null, jobType: sn(j.job_type) as JobType | null,
    payType: sn(j.pay_type) as PayType | null, payStructure: sn(j.pay_structure) as PayStructure | null, payMinPaise: n(j.pay_min_paise), payMaxPaise: n(j.pay_max_paise),
    city: sn(j.city), isRemote: j.is_remote === true, deadlineAt: sn(j.deadline_at), startDate: sn(j.start_date), duration: s(j.duration_text), workingHours: s(j.working_hours_text),
    tools: arr(j.tools).filter((x): x is string => typeof x === 'string'), revisionPolicy: s(j.revision_policy), openings: n(j.openings) ?? 1, hiresCount: n(j.hires_count) ?? 0,
    publishedAt: sn(j.published_at), createdAt: s(j.created_at), companyName: s(r.company_name),
    skills: arr(r.skills).map((x) => {
      const k = o(x);
      return { skillId: s(k.skill_id), name: s(k.name), requirement: k.requirement === 'preferred' ? ('preferred' as const) : ('required' as const), category: sn(k.category) };
    }),
    applicationCount: n(r.application_count) ?? 0, termsLocked: r.terms_locked === true, acceptingApplications: r.accepting_applications === true, canPublish: r.can_publish === true,
    issues: arr(r.issues).map((x) => ({ field: s(o(x).field), message: s(o(x).message) })).filter((i) => i.message),
    revisions: arr(r.revisions).map((x) => {
      const k = o(x);
      return { revisionNo: n(k.revision_no) ?? 0, reason: s(k.reason), at: s(k.at), changes: o(k.changes) as RevisionEntry['changes'] };
    }),
  };
}

/** Saved record -> editable form (so editing starts from exactly what is stored). */
export function fromJob(j: MyJob): JobForm {
  return {
    title: j.title, description: j.description, deliverables: j.deliverables, acceptanceCriteria: j.acceptanceCriteria, tools: j.tools.join(', '), revisionPolicy: j.revisionPolicy,
    industryId: j.industryId, roleId: j.roleId,
    requiredSkillIds: j.skills.filter((k) => k.requirement === 'required').map((k) => k.skillId),
    preferredSkillIds: j.skills.filter((k) => k.requirement === 'preferred').map((k) => k.skillId),
    experienceLevel: j.experienceLevel, jobType: j.jobType, payType: j.payType, payStructure: j.payStructure ?? 'range',
    payMin: paiseToRupees(j.payMinPaise), payMax: paiseToRupees(j.payMaxPaise),
    location: j.isRemote ? 'remote' : 'city', city: j.city ?? '', deadline: isoToDeadlineDate(j.deadlineAt), startDate: j.startDate ?? '',
    duration: j.duration, workingHours: j.workingHours, openings: String(j.openings),
  };
}

// ---- job card (the same shape for the preview, the saved record and the feed) -----------------------------------------

export type JobCard = {
  title: string; company: string; pay: string; location: string; jobType: string; experience: string; deadline: string; skills: string[];
};
export type CardInput = PayFields & {
  title: string; company: string; city: string | null; isRemote: boolean; jobType: JobType | null; experienceLevel: ExperienceLevel | null;
  deadlineDate: string; requiredSkillNames: string[];
};
export function jobCardFrom(c: CardInput): JobCard {
  return {
    title: c.title.trim() || 'Untitled job',
    company: c.company,
    pay: formatPay(c),
    location: c.isRemote ? 'Remote' : c.city?.trim() || 'Not provided',
    jobType: jobTypeLabel(c.jobType),
    experience: experienceLabel(c.experienceLevel),
    deadline: c.deadlineDate ? `Apply by ${c.deadlineDate}` : 'Deadline: Not provided',
    skills: c.requiredSkillNames.slice(0, 3),
  };
}
export function cardFromJob(j: MyJob): JobCard {
  return jobCardFrom({
    title: j.title, company: j.companyName, payType: j.payType, payStructure: j.payStructure, payMinPaise: j.payMinPaise, payMaxPaise: j.payMaxPaise,
    city: j.city, isRemote: j.isRemote, jobType: j.jobType, experienceLevel: j.experienceLevel, deadlineDate: isoToDeadlineDate(j.deadlineAt),
    requiredSkillNames: j.skills.filter((k) => k.requirement === 'required').map((k) => k.name),
  });
}
/** The live preview from the form; `skillName` resolves ids to catalogue names. */
export function cardFromForm(f: JobForm, company: string, skillName: (id: string) => string): JobCard {
  const min = rupeesToPaise(f.payMin);
  const max = rupeesToPaise(f.payMax);
  const range = f.payStructure === 'range' && min !== null && max !== null && max >= min;
  return jobCardFrom({
    title: f.title, company, payType: f.payType, payStructure: min === null ? null : range ? 'range' : 'fixed', payMinPaise: min, payMaxPaise: range ? max : null,
    city: f.location === 'city' ? f.city : null, isRemote: f.location === 'remote', jobType: f.jobType, experienceLevel: f.experienceLevel,
    deadlineDate: isValidDate(f.deadline.trim()) ? f.deadline.trim() : '', requiredSkillNames: f.requiredSkillIds.map(skillName),
  });
}

// ---- list ------------------------------------------------------------------------------------------------------------------

export type JobRow = {
  id: string; title: string; state: JobState; deadlineAt: string | null; createdAt: string; city: string | null; isRemote: boolean;
  openings: number; hiresCount: number; applicationCount: number; newCount: number; acceptingApplications: boolean; pay: string;
};
export type JobList = { items: JobRow[]; total: number; hasMore: boolean; counts: Record<JobState, number> };

export function parseJobList(raw: unknown): JobList | null {
  const r = o(raw);
  if (!Array.isArray(r.items)) return null;
  const c = o(r.counts);
  return {
    total: n(r.total) ?? 0, hasMore: r.has_more === true,
    counts: { draft: n(c.draft) ?? 0, open: n(c.open) ?? 0, closed: n(c.closed) ?? 0, filled: n(c.filled) ?? 0 },
    items: r.items.flatMap((x) => {
      const k = o(x);
      const st = s(k.state) as JobState;
      if (typeof k.id !== 'string' || !STATES.includes(st)) return [];
      return [{
        id: k.id, title: s(k.title), state: st, deadlineAt: sn(k.deadline_at), createdAt: s(k.created_at), city: sn(k.city), isRemote: k.is_remote === true,
        openings: n(k.openings) ?? 1, hiresCount: n(k.hires_count) ?? 0, applicationCount: n(k.application_count) ?? 0, newCount: n(k.new_count) ?? 0, acceptingApplications: k.accepting_applications === true,
        pay: formatPay({ payType: sn(k.pay_type) as PayType | null, payStructure: sn(k.pay_structure) as PayStructure | null, payMinPaise: n(k.pay_min_paise), payMaxPaise: n(k.pay_max_paise) }),
      }];
    }),
  };
}

/** Only the recorded fields a company may change once applicants exist. */
export const REVISABLE_FIELDS = ['deliverables', 'acceptance_criteria', 'duration_text', 'start_date', 'working_hours_text', 'tools', 'revision_policy', 'deadline_at'] as const;
export const FIELD_NAME: Record<string, string> = {
  deliverables: 'Deliverables', acceptance_criteria: 'Acceptance criteria', duration_text: 'Expected duration', start_date: 'Start date',
  working_hours_text: 'Working hours / time zone', tools: 'Tools', revision_policy: 'Revision expectations', deadline_at: 'Application deadline',
};
