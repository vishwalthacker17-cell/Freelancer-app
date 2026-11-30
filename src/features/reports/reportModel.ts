// Pure types, parsers, labels and safety guidance for reports and the moderator queue (no I/O, unit-tested in Node).
//
// Wording rule: a report is a request for a person to look. Nothing here says a job or a person is fraudulent, and the
// app never claims it detected anything. Moderator "outcomes" are recorded recommendations; they change nothing by themselves.

export type TargetKind = 'job' | 'company' | 'applicant' | 'project_party';
export type TargetType = 'job' | 'user';
export const targetTypeOf = (k: TargetKind): TargetType => (k === 'job' ? 'job' : 'user');

export type ReportCategory =
  | 'fake_or_misleading_job' | 'unrealistic_pay_or_terms' | 'unpaid_production_work' | 'advance_fee_or_suspicious_payment' | 'off_platform_pressure'
  | 'misrepresented_profile_or_work' | 'harassment_abuse_inappropriate' | 'spam_or_duplicate' | 'other';

export const CATEGORIES: { value: ReportCategory; label: string; hint: string; jobs: boolean; users: boolean }[] = [
  { value: 'fake_or_misleading_job', label: 'Suspected fake or misleading job', hint: 'The job or company does not seem to be what it says.', jobs: true, users: true },
  { value: 'unrealistic_pay_or_terms', label: 'Unrealistic pay or misleading terms', hint: 'The pay, scope or terms look far from realistic, or change from what was described.', jobs: true, users: true },
  { value: 'unpaid_production_work', label: 'Asks for unpaid production work or a long unpaid test', hint: 'Finished work, or an extensive test, is requested for free before any agreement.', jobs: true, users: true },
  { value: 'advance_fee_or_suspicious_payment', label: 'Asks for an advance fee or a suspicious payment', hint: 'You are asked to pay, or to receive and forward money.', jobs: true, users: true },
  { value: 'off_platform_pressure', label: 'Pressure to move communication or payment off-platform', hint: 'You are pushed to leave the app for chat, files or payment.', jobs: true, users: true },
  { value: 'misrepresented_profile_or_work', label: 'Misrepresented profile or work sample', hint: 'A profile or sample seems to claim work that is not theirs.', jobs: false, users: true },
  { value: 'harassment_abuse_inappropriate', label: 'Harassment, abuse or inappropriate content', hint: 'Abusive, threatening, discriminatory or inappropriate behaviour or content.', jobs: true, users: true },
  { value: 'spam_or_duplicate', label: 'Spam or duplicate', hint: 'Repeated or irrelevant posts or messages.', jobs: true, users: true },
  { value: 'other', label: 'Something else', hint: 'Tell us what concerns you.', jobs: true, users: true },
];
export const categoriesFor = (type: TargetType) => CATEGORIES.filter((c) => (type === 'job' ? c.jobs : c.users));
export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));

export const DETAILS_MAX = 1000;
export function validateReport(category: string | null, type: TargetType, details: string): string | null {
  if (!category || !categoriesFor(type).some((c) => c.value === category)) return 'Choose what best describes the problem.';
  if (details.trim().length > DETAILS_MAX) return `Use at most ${DETAILS_MAX} characters.`;
  return null;
}

export const REPORT_NOTICE = 'A person will review your report. A report does not mean the job or person has been found to break any rules, and nothing happens automatically. The person you report is not told who reported, and your report does not give anyone access to their private information.';
export const DETAILS_HELP = 'Say what you saw, in your own words. Do not include passwords, bank or card details, or other people\'s personal data.';
export const confirmationText = (reference: string): string => `Report received. Your reference is ${reference}. A moderator will review it. Thank you for helping keep the marketplace safe.`;

// ---- safety guidance (general reminders based on common marketplace risk patterns) ----------------------------------------------------------
export const SAFETY_TIPS: { title: string; text: string }[] = [
  { title: 'Offers that look too good', text: 'Be careful with pay far above similar work, or promises of guaranteed income for little effort.' },
  { title: 'Vague scope', text: 'Ask for a clear description of the work, the deliverables and what "done" means. Be cautious if the scope stays vague or keeps growing.' },
  { title: 'Free production work', text: 'A short, small sample can be reasonable. Be cautious if you are asked for finished work, or a long test, for free before any agreement.' },
  { title: 'Advance fees and odd payments', text: 'A genuine client does not ask you to pay to get work, buy equipment for them, or receive money and send it on.' },
  { title: 'Moving off the platform', text: 'Be cautious if someone presses you to move chat, files or payment elsewhere quickly. Agreed terms and work stay documented in the project here.' },
  { title: 'Never share secrets', text: 'Do not share bank or card details, one-time codes, passwords or identity documents in messages.' },
];
export const SAFETY_NOTE = 'These are general reminders, not a judgement about any job or person. The marketplace does not detect fraud automatically; if something worries you, report it and a person will look at it.';

// ---- the reporter's own list ------------------------------------------------------------------------------------------------------------
export type MyReport = { reference: string; category: string; createdAt: string; target: string; status: 'received' | 'in_review' | 'reviewed' };
export const MY_STATUS_LABEL: Record<MyReport['status'], string> = { received: 'Received', in_review: 'Being reviewed', reviewed: 'Reviewed' };

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

export function parseSubmitResult(raw: unknown): { id: string; reference: string } | null {
  const r = o(raw);
  return typeof r.id === 'string' && /^RPT-[0-9A-F]{8}$/.test(s(r.reference)) ? { id: r.id, reference: s(r.reference) } : null;
}
export function parseMyReports(raw: unknown): MyReport[] {
  return arr(raw).flatMap((x) => {
    const r = o(x);
    const status = r.status === 'received' || r.status === 'in_review' || r.status === 'reviewed' ? r.status : null;
    return s(r.reference) && status ? [{ reference: s(r.reference), category: s(r.category), createdAt: s(r.created_at), target: s(r.target), status }] : [];
  });
}

// ---- moderation -----------------------------------------------------------------------------------------------------------------------------
export type ReportState = 'open' | 'reviewing' | 'actioned' | 'dismissed';
export const STATES: ReportState[] = ['open', 'reviewing', 'actioned', 'dismissed'];
export const STATE_LABEL: Record<ReportState, string> = { open: 'Open', reviewing: 'Reviewing', actioned: 'Actioned', dismissed: 'Dismissed' };
export type Outcome = 'escalated_to_team' | 'warning_recommended' | 'closure_recommended';
export const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: 'escalated_to_team', label: 'Escalate to the team' },
  { value: 'warning_recommended', label: 'Recommend a warning' },
  { value: 'closure_recommended', label: 'Recommend closing the job' },
];
export const OUTCOME_LABEL: Record<string, string> = { ...Object.fromEntries(OUTCOMES.map((x) => [x.value, x.label])), no_violation_found: 'No violation found' };
export const ENFORCEMENT_NOTICE = 'Recording an action is a note for the team. It does not close a job, suspend an account or remove content. Those steps need team approval and a separate audited process.';
export const RATIONALE_MIN = 10;

export type QueueRow = { id: string; reference: string; state: ReportState; category: string; createdAt: string; targetType: TargetType; target: string; hasDetails: boolean };
export type Queue = { rows: QueueRow[]; counts: Record<ReportState, number>; hasMore: boolean };
const asState = (v: unknown): ReportState | null => (STATES.includes(v as ReportState) ? (v as ReportState) : null);
export function parseQueue(raw: unknown): Queue {
  const r = o(raw); const c = o(r.counts);
  return {
    rows: arr(r.items).flatMap((x) => {
      const i = o(x); const st = asState(i.state);
      return typeof i.id === 'string' && st ? [{ id: i.id, reference: s(i.reference), state: st, category: s(i.category), createdAt: s(i.created_at), targetType: i.target_type === 'job' ? 'job' as const : 'user' as const, target: s(i.target) || 'Removed item', hasDetails: i.has_details === true }] : [];
    }),
    counts: { open: n(c.open), reviewing: n(c.reviewing), actioned: n(c.actioned), dismissed: n(c.dismissed) },
    hasMore: r.has_more === true,
  };
}

export type HistoryEntry = { action: string; fromState: string; toState: string; outcome: string; rationale: string; at: string; moderator: string };
export type ReportDetail = {
  id: string; reference: string; state: ReportState; category: string; details: string; createdAt: string; reviewedAt: string | null; targetType: TargetType;
  target: { type: string; label: string; state: string; company: string; description: string; deliverables: string; role: string; accountState: string };
  reporter: { role: string; name: string }; otherReports: number; history: HistoryEntry[];
  can: { startReview: boolean; dismiss: boolean; action: boolean; note: boolean };
};
export function parseDetail(raw: unknown): ReportDetail | null {
  const r = o(raw); const rep = o(r.report); const t = o(r.target); const who = o(r.reporter); const can = o(r.can);
  const st = asState(rep.state);
  if (typeof rep.id !== 'string' || !st) return null;
  return {
    id: rep.id, reference: s(rep.reference), state: st, category: s(rep.category), details: s(rep.details), createdAt: s(rep.created_at), reviewedAt: s(rep.reviewed_at) || null, targetType: rep.target_type === 'job' ? 'job' : 'user',
    target: { type: s(t.type), label: s(t.label) || 'Removed item', state: s(t.state), company: s(t.company), description: s(t.description), deliverables: s(t.deliverables), role: s(t.role), accountState: s(t.account_state) },
    reporter: { role: s(who.role) || 'unknown', name: s(who.display_name) || 'Account removed' }, otherReports: n(r.other_reports_on_target),
    history: arr(r.history).map((x) => { const h = o(x); return { action: s(h.action), fromState: s(h.from_state), toState: s(h.to_state), outcome: s(h.outcome), rationale: s(h.rationale), at: s(h.at), moderator: s(h.moderator) || 'Moderator' }; }),
    can: { startReview: can.start_review === true, dismiss: can.dismiss === true, action: can.action === true, note: can.note === true },
  };
}
export const ACTION_LABEL: Record<string, string> = { review_started: 'Review started', note: 'Internal note', dismissed: 'Dismissed', actioned: 'Action recorded' };
export const when = (at: string): string => `${at.slice(0, 16).replace('T', ' ')} UTC`;
