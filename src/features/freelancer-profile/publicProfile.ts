// Pure shape + tolerant parser for the server-built public profile (no I/O, testable in Node).
// The server view contains no email, phone, age, PAN/verification data or CV reference;
// storage paths (the ref field) are deliberately dropped here: only a file COUNT is kept.

export type PublicProfile = {
  visibleToCompanies: boolean;
  displayName: string;
  headline: string;
  summary: string;
  city: string;
  employmentStatus: string;
  experienceSummary: string;
  availability: string;
  skills: { name: string; level: string | null; years: number | null; sectors: string[] }[];
  experience: { title: string; organisation: string; start: string; end: string; isCurrent: boolean; description: string; responsibilities: string; outcomes: string }[];
  portfolio: {
    id: string;
    title: string;
    summary: string;
    problemBrief: string;
    contributionRole: string;
    deliverables: string;
    tools: string[];
    periodStart: string;
    periodEnd: string;
    outcome: string;
    publicUrl: string;
    isRedacted: boolean;
    skills: string[];
    mediaCount: number;
  }[];
};

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === 'string');
const month = (v: unknown): string => s(v).slice(0, 7);

export function parsePublicProfile(raw: unknown): PublicProfile | null {
  if (raw === null || raw === undefined) return null;
  const r = o(raw);
  if (typeof r.id !== 'string') return null;
  return {
    visibleToCompanies: r.visible_to_companies === true,
    displayName: s(r.display_name),
    headline: s(r.headline),
    summary: s(r.summary),
    city: s(r.city),
    employmentStatus: s(r.employment_status),
    experienceSummary: s(r.experience_summary),
    availability: s(r.availability_note),
    skills: arr(r.skills).map((x) => {
      const k = o(x);
      return { name: s(k.name), level: typeof k.level === 'string' ? k.level : null, years: typeof k.years === 'number' ? k.years : k.years ? Number(k.years) : null, sectors: strs(k.sectors) };
    }),
    experience: arr(r.experience).map((x) => {
      const e = o(x);
      return { title: s(e.title), organisation: s(e.organisation_label), start: month(e.start_date), end: month(e.end_date), isCurrent: e.is_current === true, description: s(e.description), responsibilities: s(e.responsibilities), outcomes: s(e.outcomes) };
    }),
    portfolio: arr(r.portfolio).map((x) => {
      const p = o(x);
      return {
        id: s(p.id),
        title: s(p.title),
        summary: s(p.summary),
        problemBrief: s(p.problem_brief),
        contributionRole: s(p.contribution_role),
        deliverables: s(p.deliverables_text),
        tools: strs(p.tools),
        periodStart: month(p.period_start),
        periodEnd: month(p.period_end),
        outcome: s(p.outcome),
        publicUrl: s(p.public_url),
        isRedacted: p.is_redacted === true,
        skills: strs(p.skills),
        mediaCount: arr(p.media).length,
      };
    }),
  };
}

