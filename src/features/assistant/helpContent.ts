// Approved help content and a deterministic FAQ matcher. This is NOT AI: answers are fixed text written
// by the team and returned verbatim, never generated. Wording about verification and privacy reuses the
// single privacy content module so that legal review changes one place.
//
// No I/O, no network, no user data: the matcher only sees the question the user typed.
import { AGE_NOTICE, CV_NOTICE, GST_WHY_REQUIRED, PAN_NOTICES, PHONE_NOTICE } from '../../shared/content/privacy.ts';

export type HelpAudience = 'all' | 'freelancer' | 'company';
export type HelpTopic = 'applying' | 'statuses' | 'profile' | 'posting' | 'verification' | 'privacy' | 'workroom';

export type HelpEntry = {
  id: string;
  topic: HelpTopic;
  audience: HelpAudience;
  question: string;
  answer: string[]; // paragraphs
  keywords: string[]; // lower-case words or short phrases
};

export const TOPIC_LABEL: Record<HelpTopic, string> = {
  applying: 'Applying for jobs',
  statuses: 'Application statuses',
  profile: 'Editing your profile',
  posting: 'Posting jobs',
  verification: 'Verification',
  privacy: 'Privacy',
  workroom: 'The project workroom',
};

/** The helper is rule-based. Every screen that shows it must show this label. */
export const GUIDED_LABEL = 'Guided helper (not AI)';
export const GUIDED_NOTE =
  'This helper follows fixed rules and approved help text. It does not use artificial intelligence and does not read your account data.';

/** Status names are exact and fixed by the product. */
export const APPLICATION_STATUSES = ['Applied', 'Viewed', 'Shortlisted', 'Rejected', 'Hired'] as const;

export const HELP_ENTRIES: HelpEntry[] = [
  {
    id: 'apply-how',
    topic: 'applying',
    audience: 'freelancer',
    question: 'How do I apply for a job?',
    answer: [
      'Open a job from Jobs, read the details, then choose Apply. You review a snapshot of your profile and CV, can add a short note, and confirm before it is sent.',
      'You can apply to a job once. Applying is free.',
    ],
    keywords: ['apply', 'applying', 'application', 'send', 'submit', 'job', 'how to apply', 'free', 'cost'],
  },
  {
    id: 'apply-after',
    topic: 'applying',
    audience: 'freelancer',
    question: 'What happens after I apply?',
    answer: [
      'The company sees your application with the profile and CV snapshot you submitted. Its status then moves through the stages listed under "What do the application statuses mean?".',
      'You can follow each application under Applications and you receive an in-app notification when its status changes.',
    ],
    keywords: ['after', 'applied', 'happens', 'next', 'offers', 'notification', 'track', 'follow'],
  },
  {
    id: 'status-meaning',
    topic: 'statuses',
    audience: 'all',
    question: 'What do the application statuses mean?',
    answer: [
      'Applied: your application was sent and the company has not opened it yet.',
      'Viewed: the company opened your application. It is not a decision.',
      'Shortlisted: the company is considering you. It is not a job offer.',
      'Rejected: the company will not take this application further.',
      'Hired: the company chose you. A project workroom is opened for the work.',
    ],
    keywords: ['status', 'statuses', 'applied', 'viewed', 'shortlisted', 'rejected', 'hired', 'mean', 'stage', 'stages'],
  },
  {
    id: 'profile-edit',
    topic: 'profile',
    audience: 'freelancer',
    question: 'How do I edit my profile?',
    answer: [
      'Go to Accounts, then Profile. You can edit your about text, skills, interested fields, experience, education, portfolio and CV.',
      'Changes apply to future applications. An application you already sent keeps the snapshot you submitted.',
    ],
    keywords: ['edit', 'profile', 'update', 'change', 'skills', 'experience', 'education', 'portfolio', 'cv', 'resume', 'about'],
  },
  {
    id: 'job-post',
    topic: 'posting',
    audience: 'company',
    question: 'How do I post a job?',
    answer: [
      'Open Add Post, describe the work, the skills, the pay (with its basis: per project, per hour or per month) and the deadline, then save a draft. Review the preview and publish when you are ready.',
      'A draft is private. Nothing is shown to freelancers until you publish it yourself.',
    ],
    keywords: ['post', 'posting', 'publish', 'create', 'job', 'draft', 'add post', 'hire', 'listing'],
  },
  {
    id: 'job-manage',
    topic: 'posting',
    audience: 'company',
    question: 'How do I edit, close or reopen a job?',
    answer: [
      'Open the job from your company home. You can edit it, close it to stop new applications, or reopen it. Applicants and their statuses stay attached to the job.',
    ],
    keywords: ['edit', 'close', 'reopen', 'manage', 'job', 'delete', 'stop', 'applications'],
  },
  {
    id: 'verify-company',
    topic: 'verification',
    audience: 'company',
    question: 'Why must my company be verified?',
    answer: [
      GST_WHY_REQUIRED,
      'A format check only confirms that the GSTIN is written correctly. A demo result is labelled "Demo only" and is never shown as a real verification.',
    ],
    keywords: ['verify', 'verified', 'verification', 'gst', 'gstin', 'company', 'publish', 'badge', 'why'],
  },
  {
    id: 'verify-pan',
    topic: 'verification',
    audience: 'freelancer',
    question: 'What is PAN verification?',
    answer: [
      'PAN verification is a required step for freelancers. A format check only confirms the PAN is written correctly and does not prove your identity.',
      PAN_NOTICES.unavailable.paragraphs[0] ?? '',
      'Verification states are: format checked (not verified), pending, verified by provider, failed, and needs support.',
    ].filter(Boolean),
    keywords: ['pan', 'verify', 'verified', 'verification', 'identity', 'kyc', 'format', 'id'],
  },
  {
    id: 'privacy-who-sees',
    topic: 'privacy',
    audience: 'all',
    question: 'Who can see my information?',
    answer: [
      PHONE_NOTICE,
      CV_NOTICE,
      AGE_NOTICE,
      'Your PAN is never shown to employers or other users. We do store the account, profile, work and CV information needed to run your profile, applications and projects.',
    ],
    keywords: ['privacy', 'private', 'see', 'visible', 'information', 'data', 'phone', 'email', 'cv', 'age', 'pan', 'share', 'store', 'stored'],
  },
  {
    id: 'privacy-pan',
    topic: 'privacy',
    audience: 'freelancer',
    question: 'How is my PAN used?',
    answer: [
      'We use your PAN only to request identity verification. It is sent securely to our server and then to the authorised verification provider.',
      'Provisional statement: whether our platform retains it will be confirmed against the final implementation and the provider\'s terms before launch. The provider may process or retain it under its own terms.',
      'Your PAN is never shown to employers or other users.',
    ],
    keywords: ['pan', 'retain', 'retention', 'keep', 'used', 'use', 'provider', 'privacy'],
  },
  {
    id: 'workroom',
    topic: 'workroom',
    audience: 'all',
    question: 'What does the project workroom do?',
    answer: [
      'When a company hires a freelancer, a workroom opens for that project. It holds tasks, milestones, shared files, deliverables with review, a discussion thread and an activity log.',
      'Milestone amounts are the terms agreed between the two sides. The workroom does not hold or move money and does not offer payment protection.',
    ],
    keywords: ['workroom', 'project', 'tasks', 'milestones', 'files', 'deliverables', 'discussion', 'hired', 'work', 'review'],
  },
];

// ---- matching ----------------------------------------------------------------------------------------------------

const STOP = new Set(['a', 'an', 'the', 'i', 'my', 'me', 'do', 'does', 'can', 'how', 'what', 'is', 'are', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'it', 'if', 'you', 'we', 'will', 'should']);

export const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s: string): string[] => normalize(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));

export const MAX_QUESTION_LENGTH = 200;

export type HelpResult = { kind: 'answers'; entries: HelpEntry[] } | { kind: 'none'; message: string };

export const NO_ANSWER_MESSAGE =
  'No approved help text matches that question. Browse the topics below, or contact support. This helper does not guess.';

/**
 * Deterministic retrieval: an entry matches when the question shares at least one keyword with it. Ranked by
 * the number of shared keywords, then by the order in HELP_ENTRIES, so the result is the same every time.
 * `audience` hides entries meant only for the other role.
 */
export function searchHelp(question: string, audience: Exclude<HelpAudience, 'all'> | 'all' = 'all', limit = 3): HelpResult {
  const q = normalize(question.slice(0, MAX_QUESTION_LENGTH));
  const qWords = new Set(words(q));
  if (qWords.size === 0) return { kind: 'none', message: NO_ANSWER_MESSAGE };
  const scored = HELP_ENTRIES.flatMap((e, order) => {
    if (audience !== 'all' && e.audience !== 'all' && e.audience !== audience) return [];
    const score = e.keywords.reduce((n, k) => n + (k.includes(' ') ? (q.includes(k) ? 2 : 0) : qWords.has(k) ? 1 : 0), 0);
    return score > 0 ? [{ e, score, order }] : [];
  });
  if (scored.length === 0) return { kind: 'none', message: NO_ANSWER_MESSAGE };
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return { kind: 'answers', entries: scored.slice(0, limit).map((s) => s.e) };
}

export function entriesFor(audience: HelpAudience): HelpEntry[] {
  return HELP_ENTRIES.filter((e) => audience === 'all' || e.audience === 'all' || e.audience === audience);
}
