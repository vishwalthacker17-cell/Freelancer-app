// Pure parser for the freelancer job detail (`get_job_detail`). The server only returns
// what a freelancer may read: no company GSTIN, phone, e-mail or address.
import { COMPANY_BADGE_TEXT } from './jobFilters.ts';
import { jobCardFrom, type ExperienceLevel, type JobCard, type JobType, type PayStructure, type PayType, type RevisionEntry } from '../job-posting/jobModel.ts';

export type JobDetail = {
  id: string; state: string; title: string; description: string; deliverables: string; acceptanceCriteria: string; tools: string[]; revisionPolicy: string;
  startDate: string; duration: string; workingHours: string; industry: string; role: string; deadlineAt: string;
  company: { id: string; name: string; description: string; website: string; city: string; badge: { label: string; tone: 'success' | 'warning' | 'info' | 'neutral' } };
  skills: { name: string; requirement: 'required' | 'preferred'; category: string | null }[];
  jobType: JobType | null; experienceLevel: ExperienceLevel | null;
  publishedAt: string; applicationId: string | null; saved: boolean;
  accepting: boolean; applied: boolean; revisions: RevisionEntry[]; card: JobCard;
};

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const sn = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function parseJobDetail(raw: unknown): JobDetail | null {
  const r = o(raw);
  const j = o(r.job);
  if (typeof j.id !== 'string' || !s(j.title)) return null;
  const c = o(r.company);
  const badgeKey = s(c.badge) || 'not_verified';
  const skills = arr(r.skills).map((x) => {
    const k = o(x);
    return { name: s(k.name), requirement: k.requirement === 'preferred' ? ('preferred' as const) : ('required' as const), category: sn(k.category) };
  });
  const deadline = sn(j.deadline_at);
  const card = jobCardFrom({
    title: s(j.title), company: s(c.name) || 'Company', payType: sn(j.pay_type) as PayType | null, payStructure: sn(j.pay_structure) as PayStructure | null,
    payMinPaise: n(j.pay_min_paise), payMaxPaise: n(j.pay_max_paise), city: sn(j.city), isRemote: j.is_remote === true, jobType: sn(j.job_type) as JobType | null,
    experienceLevel: sn(j.experience_level) as ExperienceLevel | null,
    deadlineDate: deadline ? new Date(new Date(deadline).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : '',
    requiredSkillNames: skills.filter((k) => k.requirement === 'required').map((k) => k.name),
  });
  return {
    id: j.id, state: s(j.state), title: s(j.title), description: s(j.description), deliverables: s(j.deliverables), acceptanceCriteria: s(j.acceptance_criteria),
    tools: arr(j.tools).filter((x): x is string => typeof x === 'string'), revisionPolicy: s(j.revision_policy), startDate: s(j.start_date), duration: s(j.duration_text),
    workingHours: s(j.working_hours_text), industry: s(j.industry), role: s(j.role), deadlineAt: s(j.deadline_at),
    company: { id: s(c.id), name: s(c.name) || 'Company', description: s(c.description), website: s(c.website), city: s(c.city), badge: COMPANY_BADGE_TEXT[badgeKey] ?? COMPANY_BADGE_TEXT.not_verified! },
    jobType: sn(j.job_type) as JobType | null, experienceLevel: sn(j.experience_level) as ExperienceLevel | null,
    publishedAt: s(j.published_at), applicationId: sn(r.application_id), saved: r.saved === true,
    skills, accepting: r.accepting_applications === true, applied: r.applied === true,
    revisions: arr(r.revisions).map((x) => {
      const k = o(x);
      return { revisionNo: n(k.revision_no) ?? 0, reason: s(k.reason), at: s(k.at), changes: o(k.changes) as RevisionEntry['changes'] };
    }),
    card,
  };
}
