// Pure types, tolerant parsers, labels and validation for the project workroom (no I/O, unit-tested in Node).
//
// The workroom is a coordination and hand-off space. Nothing here holds, releases or promises money: a
// milestone amount is an agreed term that is shown with that wording. Everything the server returns is
// parsed defensively and unknown values are dropped, never displayed as trusted.

export type ProjectState = 'setup' | 'active' | 'in_review' | 'revision_requested' | 'completed' | 'cancelled';
export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high';
export type MilestoneStatus = 'not_started' | 'in_progress' | 'submitted' | 'approved' | 'revision_requested';
export type DeliverableState = 'awaiting_submission' | 'submitted' | 'changes_requested' | 'approved';
export type ViewerRole = 'company' | 'freelancer';

export const PROJECT_STATE_LABEL: Record<ProjectState, string> = {
  setup: 'Setup', active: 'Active', in_review: 'In review', revision_requested: 'Revision requested', completed: 'Completed', cancelled: 'Cancelled',
};
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: 'To do', in_progress: 'In progress', in_review: 'In review', done: 'Done' };
/**
 * The database writes state changes as codes ("Project moved from revision_requested to in_review"). Show the labels
 * instead (usability test, Prompt 32). Only "from <code> to <code>" pairs of known codes are rewritten.
 */
export function humaniseSummary(summary: string): string {
  const labels: Record<string, string> = { ...TASK_STATUS_LABEL, ...PROJECT_STATE_LABEL };
  return summary.replace(/\bfrom ([a-z_]+) to ([a-z_]+)\b/g, (whole, a: string, b: string) =>
    labels[a] && labels[b] ? `from ${labels[a]} to ${labels[b]}` : whole);
}

export const PRIORITY_LABEL: Record<TaskPriority, string> = { low: 'Low', normal: 'Normal', high: 'High' };
export const MILESTONE_STATUS_LABEL: Record<MilestoneStatus, string> = {
  not_started: 'Not started', in_progress: 'In progress', submitted: 'Submitted', approved: 'Approved', revision_requested: 'Changes requested',
};
export const DELIVERABLE_STATE_LABEL: Record<DeliverableState, string> = {
  awaiting_submission: 'Awaiting submission', submitted: 'Submitted for review', changes_requested: 'Changes requested', approved: 'Approved',
};

export const TASK_STATUSES = Object.keys(TASK_STATUS_LABEL) as TaskStatus[];
export const PRIORITIES = Object.keys(PRIORITY_LABEL) as TaskPriority[];

/** Same transitions the database enforces (project_tasks_guard). */
export const TASK_NEXT: Record<TaskStatus, TaskStatus[]> = {
  todo: ['in_progress'], in_progress: ['todo', 'in_review'], in_review: ['in_progress', 'done'], done: ['in_progress'],
};

/** Same transitions the database enforces (project_milestones_guard); the freelancer cannot approve or request changes. */
export function milestoneNext(role: ViewerRole, status: MilestoneStatus): MilestoneStatus[] {
  const all: Record<MilestoneStatus, MilestoneStatus[]> = {
    not_started: ['in_progress'], in_progress: ['submitted'], submitted: ['approved', 'revision_requested'], approved: [], revision_requested: ['in_progress', 'submitted'],
  };
  return role === 'company' ? all[status] : all[status].filter((s) => s !== 'approved' && s !== 'revision_requested');
}

// ---- tolerant readers -------------------------------------------------------------------------------------------------------
const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const sn = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : 0);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
const PROJECT_STATES = Object.keys(PROJECT_STATE_LABEL) as ProjectState[];
const MILESTONE_STATUSES = Object.keys(MILESTONE_STATUS_LABEL) as MilestoneStatus[];
const DELIVERABLE_STATES = Object.keys(DELIVERABLE_STATE_LABEL) as DeliverableState[];

// ---- overview ---------------------------------------------------------------------------------------------------------------
export type NextActionCode =
  | 'activate' | 'review_deliverables' | 'add_tasks' | 'follow_progress' | 'wait_for_start' | 'submit_changes'
  | 'wait_for_review' | 'work_on_tasks' | 'submit_deliverable' | 'none';
const NEXT_CODES: NextActionCode[] = ['activate', 'review_deliverables', 'add_tasks', 'follow_progress', 'wait_for_start', 'submit_changes', 'wait_for_review', 'work_on_tasks', 'submit_deliverable', 'none'];

export type Scope = { description: string; deliverables: string; acceptance: string; pay: string; startDate: string; deadline: string; duration: string };
export type ActivityItem = { action: string; summary: string; at: string; actor: string; entityType: string; entityId: string };
export type Overview = {
  project: { id: string; title: string; state: ProjectState; startDate: string | null; dueDate: string | null; createdAt: string; cancelReason: string; applicationId: string; jobId: string };
  scope: Scope;
  parties: { company: string; freelancer: string; companyUserId: string; freelancerUserId: string };
  viewer: { role: ViewerRole; writable: boolean; canManage: boolean; nextStates: ProjectState[] };
  progress: { tasksTotal: number; openTasks: number; overdueTasks: number; milestonesTotal: number; milestonesDueSoon: number; milestonesOverdue: number; deliverablesWaiting: number };
  nextAction: NextActionCode;
  recent: ActivityItem[];
};

/** Money text from integer paise. Terms only; never a payment amount. */
export function rupeesText(paise: number | null): string {
  if (paise === null || !Number.isFinite(paise)) return 'Not provided';
  const r = paise / 100;
  return `₹${Number.isInteger(r) ? r.toLocaleString('en-IN') : r.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const PAY_BASIS: Record<string, string> = { per_project: 'per project', per_hour: 'per hour', per_month: 'per month' };
export function scopePay(sc: Record<string, unknown>): string {
  const min = typeof sc.pay_min_paise === 'number' ? sc.pay_min_paise : null;
  if (min === null) return 'Not provided';
  const max = typeof sc.pay_max_paise === 'number' ? sc.pay_max_paise : null;
  const basis = PAY_BASIS[s(sc.pay_type)] ?? '';
  const amount = sc.pay_structure === 'range' && max !== null ? `${rupeesText(min)} to ${rupeesText(max)}` : rupeesText(min);
  return `${amount}${basis ? ` ${basis}` : ''}`;
}

function parseActivity(raw: unknown): ActivityItem[] {
  return arr(raw).flatMap((x) => {
    const a = o(x);
    return s(a.summary) ? [{ action: s(a.action), summary: humaniseSummary(s(a.summary)), at: s(a.at), actor: s(a.actor) || 'System', entityType: s(a.entity_type), entityId: s(a.entity_id) }] : [];
  });
}

export function parseOverview(raw: unknown): Overview | null {
  const r = o(raw);
  const p = o(r.project);
  const state = oneOf(p.state, PROJECT_STATES);
  const role = oneOf(o(r.viewer).role, ['company', 'freelancer'] as const);
  if (typeof p.id !== 'string' || !state || !role) return null;
  const sc = o(r.scope);
  const pr = o(r.progress);
  return {
    project: { id: p.id, title: s(p.title), state, startDate: sn(p.start_date), dueDate: sn(p.due_date), createdAt: s(p.created_at), cancelReason: s(p.cancel_reason), applicationId: s(p.application_id), jobId: s(p.job_id) },
    scope: { description: s(sc.description), deliverables: s(sc.deliverables), acceptance: s(sc.acceptance_criteria), pay: scopePay(sc), startDate: s(sc.start_date), deadline: s(sc.deadline_at).slice(0, 10), duration: s(sc.duration_text) },
    parties: {
      company: s(o(o(r.parties).company).name) || 'Company', freelancer: s(o(o(r.parties).freelancer).name) || 'Freelancer',
      companyUserId: s(o(o(r.parties).company).user_id), freelancerUserId: s(o(o(r.parties).freelancer).user_id),
    },
    viewer: { role, writable: o(r.viewer).writable === true, canManage: o(r.viewer).can_manage === true, nextStates: arr(o(r.viewer).next_states).flatMap((x) => { const v = oneOf(x, PROJECT_STATES); return v ? [v] : []; }) },
    progress: {
      tasksTotal: n(pr.tasks_total), openTasks: n(pr.open_tasks), overdueTasks: n(pr.overdue_tasks), milestonesTotal: n(pr.milestones_total),
      milestonesDueSoon: n(pr.milestones_due_soon), milestonesOverdue: n(pr.milestones_overdue), deliverablesWaiting: n(pr.deliverables_waiting),
    },
    nextAction: oneOf(r.next_action, NEXT_CODES) ?? 'none',
    recent: parseActivity(r.recent_activity),
  };
}

/** The clear primary action for this role and state. `tab` is the workroom page to open; null = informational only. */
export function nextActionInfo(code: NextActionCode): { label: string; tab: 'tasks' | 'deliverables' | 'milestones' | null; confirm?: 'activate' } {
  switch (code) {
    case 'activate': return { label: 'Activate the project', tab: null, confirm: 'activate' };
    case 'review_deliverables': return { label: 'Review submitted deliverables', tab: 'deliverables' };
    case 'add_tasks': return { label: 'Add the first tasks', tab: 'tasks' };
    case 'follow_progress': return { label: 'Follow progress in Tasks', tab: 'tasks' };
    case 'wait_for_start': return { label: 'Waiting for the company to start the project', tab: null };
    case 'submit_changes': return { label: 'Submit the requested changes', tab: 'deliverables' };
    case 'wait_for_review': return { label: 'Waiting for the company to review your submission', tab: null };
    case 'work_on_tasks': return { label: 'Work on your open tasks', tab: 'tasks' };
    case 'submit_deliverable': return { label: 'Submit your work as a deliverable', tab: 'deliverables' };
    default: return { label: 'This project is closed and read-only', tab: null };
  }
}

// ---- tasks -------------------------------------------------------------------------------------------------------------------
export type Task = {
  id: string; title: string; description: string; status: TaskStatus; priority: TaskPriority; dueDate: string | null; overdue: boolean;
  assignee: { id: string; name: string; isMe: boolean } | null; milestone: { id: string; title: string } | null; commentCount: number; fileCount: number;
};
export function parseTasks(raw: unknown): Task[] {
  return arr(raw).flatMap((x) => {
    const t = o(x);
    const status = oneOf(t.status, TASK_STATUSES);
    const priority = oneOf(t.priority, PRIORITIES) ?? 'normal';
    if (typeof t.id !== 'string' || !status) return [];
    const a = o(t.assignee);
    const m = o(t.milestone);
    return [{
      id: t.id, title: s(t.title), description: s(t.description), status, priority, dueDate: sn(t.due_date), overdue: t.overdue === true,
      assignee: typeof a.id === 'string' ? { id: a.id, name: s(a.name) || 'Member', isMe: a.is_me === true } : null,
      milestone: typeof m.id === 'string' ? { id: m.id, title: s(m.title) } : null, commentCount: n(t.comment_count), fileCount: n(t.file_count),
    }];
  });
}
export type Comment = { id: string; body: string; at: string; author: string; isMe: boolean };
export function parseComments(raw: unknown): Comment[] {
  return arr(raw).flatMap((x) => { const c = o(x); return typeof c.id === 'string' && s(c.body) ? [{ id: c.id, body: s(c.body), at: s(c.at), author: s(c.author) || 'Member', isMe: c.is_me === true }] : []; });
}

export type TaskDraft = { title: string; description: string; dueDate: string; priority: TaskPriority; assigneeId: string; milestoneId: string };
export const EMPTY_TASK: TaskDraft = { title: '', description: '', dueDate: '', priority: 'normal', assigneeId: '', milestoneId: '' };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isValidDate(v: string): boolean {
  if (!DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
export function validateTask(d: TaskDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (d.title.trim().length < 1) e.title = 'Give the task a title.';
  else if (d.title.trim().length > 160) e.title = 'Keep the title under 160 characters.';
  if (d.description.length > 4000) e.description = 'Keep the description under 4000 characters.';
  if (d.dueDate && !isValidDate(d.dueDate)) e.dueDate = 'Use a real date in the form YYYY-MM-DD.';
  return e;
}

// ---- milestones ----------------------------------------------------------------------------------------------------------------
export type Milestone = {
  id: string; title: string; expectedOutput: string; dueDate: string | null; status: MilestoneStatus; overdue: boolean;
  amountPaise: number | null; termsNote: string; tasksTotal: number; tasksDone: number;
};
export function parseMilestones(raw: unknown): Milestone[] {
  return arr(raw).flatMap((x) => {
    const m = o(x);
    const status = oneOf(m.status, MILESTONE_STATUSES);
    if (typeof m.id !== 'string' || !status) return [];
    return [{
      id: m.id, title: s(m.title), expectedOutput: s(m.expected_output), dueDate: sn(m.due_date), status, overdue: m.overdue === true,
      amountPaise: typeof m.amount_paise === 'number' ? m.amount_paise : null, termsNote: s(m.terms_note), tasksTotal: n(m.tasks_total), tasksDone: n(m.tasks_done),
    }];
  });
}
export type MilestoneDraft = { title: string; expectedOutput: string; dueDate: string; amountRupees: string; termsNote: string };
export const EMPTY_MILESTONE: MilestoneDraft = { title: '', expectedOutput: '', dueDate: '', amountRupees: '', termsNote: '' };

/** Whole rupees or rupees with up to 2 decimals -> integer paise; null for an empty box; NaN-safe (undefined = invalid). */
export function rupeesToPaise(v: string): number | null | undefined {
  const t = v.trim().replace(/,/g, '');
  if (t === '') return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return undefined;
  const paise = Math.round(Number(t) * 100);
  return paise > 0 ? paise : undefined;
}
export function validateMilestone(d: MilestoneDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (d.title.trim().length < 1) e.title = 'Give the milestone a name.';
  else if (d.title.trim().length > 160) e.title = 'Keep the name under 160 characters.';
  if (d.expectedOutput.length > 2000) e.expectedOutput = 'Keep the expected output under 2000 characters.';
  if (d.dueDate && !isValidDate(d.dueDate)) e.dueDate = 'Use a real date in the form YYYY-MM-DD.';
  if (rupeesToPaise(d.amountRupees) === undefined) e.amountRupees = 'Enter a positive amount in rupees, or leave it empty.';
  if (d.termsNote.length > 500) e.termsNote = 'Keep the note under 500 characters.';
  return e;
}
export const MILESTONE_AMOUNT_NOTICE = 'Agreed term only. This app does not hold funds, release payments, guarantee payment or provide escrow.';

// ---- files ---------------------------------------------------------------------------------------------------------------------
export const FILE_MAX_BYTES = 26214400; // 25 MB, same as the bucket limit
export const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export const FILE_TYPE_NAMES = 'PDF, PNG, JPG, WebP, TXT, DOC, DOCX, XLSX or PPTX';
export const extOf = (name: string): string => { const m = /\.([A-Za-z0-9]{1,5})$/.exec(name.trim()); return m ? m[1]!.toLowerCase() : ''; };

/** Metadata check before reading the file. Returns a plain message, or null when acceptable. */
export function validateFileMeta(f: { name: string; size: number | null }): string | null {
  if (!FILE_TYPES[extOf(f.name)]) return `This file type is not allowed. Use ${FILE_TYPE_NAMES}.`;
  if (f.size !== null && f.size <= 0) return 'That file is empty.';
  if (f.size !== null && f.size > FILE_MAX_BYTES) return 'That file is too large. The maximum size is 25 MB.';
  return null;
}

/** Checks the first bytes match the claimed extension, so a renamed or disguised file is refused. */
export function matchesContent(ext: string, head: Uint8Array): boolean {
  const is = (...b: number[]) => b.every((v, i) => head[i] === v);
  switch (ext) {
    case 'pdf': return is(0x25, 0x50, 0x44, 0x46);
    case 'png': return is(0x89, 0x50, 0x4e, 0x47);
    case 'jpg': case 'jpeg': return is(0xff, 0xd8, 0xff);
    case 'webp': return is(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;
    case 'docx': case 'xlsx': case 'pptx': return is(0x50, 0x4b, 0x03, 0x04);
    case 'doc': return is(0xd0, 0xcf, 0x11, 0xe0);
    case 'txt': return head.length > 0 && !Array.from(head).some((v) => v === 0);
    default: return false;
  }
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}
export function typeLabel(mime: string): string {
  const hit = Object.entries(FILE_TYPES).find(([, m]) => m === mime);
  return hit ? hit[0].toUpperCase().replace('JPEG', 'JPG') : 'File';
}

export type ProjectFile = {
  id: string; name: string; mime: string; sizeBytes: number; bucket: 'project-files' | 'deliverables'; ref: string; versionLabel: string; uploadedAt: string;
  uploader: { name: string; isMe: boolean }; task: { id: string; title: string } | null; milestone: { id: string; title: string } | null; inDeliverable: boolean; canRemove: boolean;
};
export function parseFiles(raw: unknown): ProjectFile[] {
  return arr(raw).flatMap((x) => {
    const f = o(x);
    const bucket = oneOf(f.bucket, ['project-files', 'deliverables'] as const);
    if (typeof f.id !== 'string' || !bucket) return [];
    const t = o(f.task); const m = o(f.milestone); const u = o(f.uploader);
    return [{
      id: f.id, name: s(f.name) || 'Untitled file', mime: s(f.mime_type), sizeBytes: n(f.size_bytes), bucket, ref: s(f.ref), versionLabel: s(f.version_label), uploadedAt: s(f.uploaded_at),
      uploader: { name: s(u.name) || 'Member', isMe: u.is_me === true },
      task: typeof t.id === 'string' ? { id: t.id, title: s(t.title) } : null, milestone: typeof m.id === 'string' ? { id: m.id, title: s(m.title) } : null,
      inDeliverable: f.in_deliverable === true, canRemove: f.can_remove === true,
    }];
  });
}

// ---- deliverables -----------------------------------------------------------------------------------------------------------------
/** Shown wherever a deliverable is approved or an amount appears. Approval is about the work, never about money. */
export const DELIVERABLE_APPROVAL_NOTICE = 'Approving records that this work was accepted for the project. It does not release, hold or guarantee any payment, and this app does not process payments. Any amount in the project is an agreed term only.';

export type FileRef = { id: string; name: string; ref: string; bucket: 'project-files' | 'deliverables'; sizeBytes: number; mime: string };
export type ReviewInfo = { decision: 'approved' | 'changes_requested'; feedback: string; at: string; reviewer: string };
export type DeliverableVersion = {
  id: string; versionNo: number; kind: 'file' | 'link'; externalUrl: string; note: string; submittedAt: string; submitter: string;
  isCurrent: boolean; isApproved: boolean; file: FileRef | null; review: ReviewInfo | null;
};
export type DeliverableChange = { at: string; by: string; reason: string; before: Record<string, unknown>; after: Record<string, unknown> };
export type Deliverable = {
  id: string; title: string; description: string; acceptance: string; expectedFormat: string; dueDate: string | null; state: DeliverableState; currentVersionNo: number;
  approvedVersionId: string | null; milestone: { id: string; title: string } | null; task: { id: string; title: string } | null;
  versions: DeliverableVersion[]; changes: DeliverableChange[];
};

function parseVersion(y: unknown): DeliverableVersion | null {
  const v = o(y);
  const kind = oneOf(v.kind, ['file', 'link'] as const);
  if (typeof v.id !== 'string' || !kind) return null;
  const f = o(v.file); const r = o(v.review);
  const decision = oneOf(r.decision, ['approved', 'changes_requested'] as const);
  const bucket = oneOf(f.bucket, ['project-files', 'deliverables'] as const);
  return {
    id: v.id, versionNo: n(v.version_no), kind, externalUrl: isAllowedLink(s(v.external_url)) ? s(v.external_url) : '', note: s(v.note), submittedAt: s(v.submitted_at), submitter: s(v.submitter) || 'Member',
    isCurrent: v.is_current === true, isApproved: v.is_approved === true,
    file: typeof f.ref === 'string' && bucket ? { id: s(f.id), name: s(f.name) || 'File', ref: f.ref, bucket, sizeBytes: n(f.size_bytes), mime: s(f.mime_type) } : null,
    review: decision ? { decision, feedback: s(r.feedback), at: s(r.at), reviewer: s(r.reviewer) || 'Reviewer' } : null,
  };
}
export function parseDeliverables(raw: unknown): Deliverable[] {
  return arr(raw).flatMap((x) => {
    const d = o(x);
    const state = oneOf(d.state, DELIVERABLE_STATES);
    if (typeof d.id !== 'string' || !state) return [];
    const m = o(d.milestone); const t = o(d.task);
    return [{
      id: d.id, title: s(d.title), description: s(d.description), acceptance: s(d.acceptance_criteria), expectedFormat: s(d.expected_format), dueDate: sn(d.due_date), state,
      currentVersionNo: n(d.current_version_no), approvedVersionId: sn(d.approved_version_id),
      milestone: typeof m.id === 'string' ? { id: m.id, title: s(m.title) } : null, task: typeof t.id === 'string' ? { id: t.id, title: s(t.title) } : null,
      versions: arr(d.versions).flatMap((y) => { const v = parseVersion(y); return v ? [v] : []; }).sort((a, b) => a.versionNo - b.versionNo), // chronological
      changes: arr(d.changes).flatMap((c) => { const k = o(c); return s(k.reason) ? [{ at: s(k.at), by: s(k.by) || 'Company', reason: s(k.reason), before: o(k.before), after: o(k.after) }] : []; }),
    }];
  });
}

export type VersionDetail = {
  deliverable: { id: string; title: string; state: DeliverableState; projectId: string; acceptance: string; expectedFormat: string };
  version: DeliverableVersion; canReview: boolean;
};
export function parseVersionDetail(raw: unknown): VersionDetail | null {
  const r = o(raw); const d = o(r.deliverable);
  const state = oneOf(d.state, DELIVERABLE_STATES);
  const version = parseVersion(r.version);
  if (typeof d.id !== 'string' || !state || !version) return null;
  return { deliverable: { id: d.id, title: s(d.title), state, projectId: s(d.project_id), acceptance: s(d.acceptance_criteria), expectedFormat: s(d.expected_format) }, version, canReview: r.can_review === true };
}

/** What changed between two versions of the agreed text, in plain words (title, description, criteria, format, due date). */
const CHANGE_LABEL: Record<string, string> = { title: 'Title', description: 'Description', acceptance_criteria: 'Acceptance criteria', expected_format: 'Expected format', due_date: 'Due date' };
export function describeChange(c: DeliverableChange): string[] {
  return Object.keys(CHANGE_LABEL).flatMap((k) => {
    const b = c.before[k] ?? null; const a = c.after[k] ?? null;
    return b === a ? [] : [`${CHANGE_LABEL[k]}: ${b === null || b === '' ? 'not set' : String(b)} -> ${a === null || a === '' ? 'not set' : String(a)}`];
  });
}

/** Mirror of the database allow-list for external links (the database is the authority). */
export const ALLOWED_LINK_HOSTS = ['figma.com', 'github.com', 'gitlab.com', 'drive.google.com', 'docs.google.com', 'dropbox.com', 'youtube.com', 'youtu.be', 'vimeo.com', 'loom.com', 'behance.net', 'dribbble.com', 'notion.so', 'canva.com'];
export const ALLOWED_LINKS_TEXT = 'Figma, GitHub, GitLab, Google Drive or Docs, Dropbox, YouTube, Vimeo, Loom, Behance, Dribbble, Notion or Canva links (https only)';
export function isAllowedLink(v: string): boolean {
  const u = v.trim();
  if (u.length > 500 || !/^https:\/\//i.test(u)) return false;
  const host = /^https:\/\/([^/?#]*)/i.exec(u)?.[1]?.toLowerCase() ?? '';
  if (!/^[a-z0-9.-]+$/.test(host)) return false; // rules out user-info (@), ports and odd characters
  return ALLOWED_LINK_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}
export const isHttpsUrl = isAllowedLink; // kept for callers: a submission link must be https AND on the allow-list

export type DeliverableDraft = { title: string; description: string; acceptance: string; expectedFormat: string; dueDate: string; milestoneId: string; taskId: string; reason: string };
export const EMPTY_DELIVERABLE: DeliverableDraft = { title: '', description: '', acceptance: '', expectedFormat: '', dueDate: '', milestoneId: '', taskId: '', reason: '' };
export function validateDeliverable(d: DeliverableDraft, editing = false): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.title.trim()) e.title = 'Give the deliverable a title.';
  else if (d.title.trim().length > 160) e.title = 'Keep the title under 160 characters.';
  if (d.description.length > 4000) e.description = 'Keep the description under 4000 characters.';
  if (d.acceptance.length > 4000) e.acceptance = 'Keep the acceptance criteria under 4000 characters.';
  if (d.expectedFormat.length > 500) e.expectedFormat = 'Keep the expected format under 500 characters.';
  if (d.dueDate && !isValidDate(d.dueDate)) e.dueDate = 'Use a real date in the form YYYY-MM-DD.';
  if (editing && d.reason.trim().length < 5) e.reason = 'Say why the agreed deliverable is changing (at least 5 characters). The freelancer can see this.';
  return e;
}

/** A display-safe file name: no path parts or control characters, bounded length. Only ever shown as text, never used in a path. */
export function safeFileName(name: string): string {
  const base = name.replace(/[\\/]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (base.length <= 120) return base || 'file';
  const ext = /\.[A-Za-z0-9]{1,5}$/.exec(base)?.[0] ?? '';
  return `${base.slice(0, 120 - ext.length)}${ext}`;
}
export const REVIEW_FEEDBACK_MIN = 10;
export function reviewProblem(decision: 'approved' | 'changes_requested', feedback: string): string | null {
  return decision === 'changes_requested' && feedback.trim().length < REVIEW_FEEDBACK_MIN ? `Say specifically what should change (at least ${REVIEW_FEEDBACK_MIN} characters).` : null;
}
// ---- activity ---------------------------------------------------------------------------------------------------------------------
export function parseActivityPage(raw: unknown): { items: ActivityItem[]; hasMore: boolean } {
  const r = o(raw);
  return { items: parseActivity(r.items), hasMore: r.has_more === true };
}

// ---- discussion ---------------------------------------------------------------------------------------------------------------------
export const MESSAGE_MAX = 2000;
export const POLL_MS = 15000; // reliable refresh instead of Realtime: no subscription to drop, nothing to configure on the project
export type Message = {
  id: string; at: string; editedAt: string | null; deleted: boolean; body: string; author: string; isMe: boolean;
  task: { id: string; title: string } | null; deliverable: { id: string; title: string } | null;
};
export type MessagePage = { items: Message[]; hasMore: boolean };
/** Items arrive newest first; the page returns them oldest first for reading. Deleted messages carry no text. */
export function parseMessagePage(raw: unknown): MessagePage {
  const r = o(raw);
  const items = arr(r.items).flatMap((x) => {
    const m = o(x);
    if (typeof m.id !== 'string' || !s(m.at)) return [];
    const t = o(m.task); const d = o(m.deliverable);
    const deleted = m.deleted === true;
    return [{
      id: m.id, at: s(m.at), editedAt: sn(m.edited_at), deleted, body: deleted ? '' : s(m.body), author: s(m.author) || 'Member', isMe: m.is_me === true,
      task: typeof t.id === 'string' ? { id: t.id, title: s(t.title) } : null, deliverable: typeof d.id === 'string' ? { id: d.id, title: s(d.title) } : null,
    }];
  });
  return { items: sortMessages(items), hasMore: r.has_more === true };
}
export const sortMessages = (list: Message[]): Message[] => [...list].sort((a, b) => (a.at === b.at ? a.id.localeCompare(b.id) : a.at.localeCompare(b.at)));
/** Merge a fresher page into what is shown: same ids are replaced (edits, deletions), new ids appended, older pages kept. */
export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map((m) => [m.id, m] as const));
  for (const m of incoming) byId.set(m.id, m);
  return sortMessages([...byId.values()]);
}
export function validateMessage(text: string): string | null {
  const t = text.trim();
  if (!t) return 'Write a message first.';
  if (t.length > MESSAGE_MAX) return `Messages can be up to ${MESSAGE_MAX} characters.`;
  return null;
}
export type OutboxItem = { clientId: string; body: string; state: 'sending' | 'failed'; error: string };

// ---- activity feed categories and targets ----------------------------------------------------------------------------------------------
export type ActivityGroup = 'project' | 'task' | 'milestone' | 'file' | 'deliverable';
export const ACTIVITY_GROUP_LABEL: Record<ActivityGroup, string> = { project: 'Project', task: 'Tasks', milestone: 'Milestones', file: 'Files', deliverable: 'Deliverables' };
export function activityGroup(action: string): ActivityGroup {
  if (action.startsWith('task_')) return 'task';
  if (action.startsWith('milestone_')) return 'milestone';
  if (action === 'file_uploaded') return 'file';
  if (action.startsWith('deliverable_') || action === 'revision_requested') return 'deliverable';
  return 'project';
}
/** Which workroom page an event belongs to (null = the Overview). Entities are never opened by id from event text. */
export function activityPage(a: Pick<ActivityItem, 'action' | 'entityType'>): 'tasks' | 'milestones' | 'files' | 'deliverables' | null {
  switch (activityGroup(a.action)) {
    case 'task': return 'tasks';
    case 'milestone': return 'milestones';
    case 'file': return 'files';
    case 'deliverable': return 'deliverables';
    default: return null;
  }
}
/** The newest change request on a deliverable, so the freelancer sees what to fix where they submit (Prompt 32). */
export function latestChangeRequest(versions: { versionNo: number; review: ReviewInfo | null }[]): { versionNo: number; feedback: string; reviewer: string } | null {
  for (let i = versions.length - 1; i >= 0; i--) {
    const v = versions[i]!;
    if (v.review?.decision === 'changes_requested') return { versionNo: v.versionNo, feedback: v.review.feedback, reviewer: v.review.reviewer };
  }
  return null;
}

/** A row of the caller's own project list (Projects page). Only what the list shows; details come from the overview. */
export type ProjectListItem = { id: string; title: string; state: ProjectState; startDate: string | null; dueDate: string | null; createdAt: string };

/** Parses the projects the caller can see (RLS: hired freelancer or owning company). Unknown states and bad rows are dropped. */
export function parseProjectList(raw: unknown): ProjectListItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const r = o(x);
    const state = s(r.state) as ProjectState;
    if (typeof r.id !== 'string' || !PROJECT_STATES.includes(state)) return [];
    return [{ id: r.id, title: s(r.title) || 'Project', state, startDate: s(r.start_date) || null, dueDate: s(r.due_date) || null, createdAt: s(r.created_at) }];
  });
}

/** Open projects first (newest first), then completed and cancelled ones. */
export function sortProjects(items: ProjectListItem[]): ProjectListItem[] {
  const closed = (p: ProjectListItem) => (p.state === 'completed' || p.state === 'cancelled' ? 1 : 0);
  return [...items].sort((a, b) => closed(a) - closed(b) || b.createdAt.localeCompare(a.createdAt));
}
