// Safe error mapping. Raw errors from Supabase/PostgREST/Postgres can contain
// SQL fragments, constraint names, row values (e.g. "Key (job_id, freelancer_id)=(...)")
// or provider text. Nothing from them is ever shown to a user or logged: only a
// coarse `kind`, an app-defined `code`, and a fixed, friendly message.

export type AppErrorKind =
  | 'network'
  | 'permission_denied'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'auth'
  | 'rate_limited'
  | 'unknown';

export class AppError extends Error {
  readonly kind: AppErrorKind;
  /** App-defined, non-sensitive code (e.g. `already_applied`), if known. */
  readonly code: string | null;
  /** The form field an error belongs to (e.g. a duplicate e-mail), if any. */
  readonly field: 'email' | 'password' | null;

  constructor(kind: AppErrorKind, userMessage: string, code: string | null = null, field: 'email' | 'password' | null = null) {
    super(userMessage); // the message is ALWAYS a safe, user-facing string
    this.name = 'AppError';
    this.kind = kind;
    this.code = code;
    this.field = field;
  }
}

// Tokens raised by our own RPCs/triggers (supabase/migrations). They are fixed
// strings with no data in them, so they can be mapped to friendly messages.
const KNOWN: Record<string, { kind: AppErrorKind; message: string }> = {
  already_applied: { kind: 'conflict', message: 'You have already applied to this job.' },
  job_not_open: { kind: 'conflict', message: 'This job is no longer accepting applications.' },
  job_not_found: { kind: 'not_found', message: 'We could not find that job.' },
  not_found: { kind: 'not_found', message: 'We could not find what you were looking for.' },
  cv_required: { kind: 'validation', message: 'Please add a CV before applying.' },
  verification_required: { kind: 'permission_denied', message: 'Complete your verification step before applying.' },
  only_freelancers_can_apply: { kind: 'permission_denied', message: 'Only freelancer accounts can apply.' },
  company_not_verified: { kind: 'permission_denied', message: 'Your company must be verified before publishing jobs.' },
  invalid_state: { kind: 'conflict', message: 'That action is not available in the current state.' },
  no_openings: { kind: 'conflict', message: 'There are no openings left for this job.' },
  min_freelancer_age: { kind: 'validation', message: 'Sign-up is not available yet.' },
  gstin_already_registered: { kind: 'conflict', message: 'A company is already registered with this GSTIN. If this is your company, contact support.' },
  verification_in_progress: { kind: 'conflict', message: 'Your GST verification is in progress. You can change the company name or GSTIN once it has finished.' },
  pay_type_required: { kind: 'validation', message: 'Choose a pay type first. Different pay types cannot be compared.' },
  invalid_pay_range: { kind: 'validation', message: 'The highest pay must not be lower than the lowest pay.' },
  invalid_sort: { kind: 'validation', message: 'That sort order is not available.' },
  invalid_posted_within: { kind: 'validation', message: 'Choose Today, Last 7 days or Last 30 days.' },
  city_and_remote_conflict: { kind: 'validation', message: 'Choose a city or Remote only, not both.' },
  profile_incomplete: { kind: 'validation', message: 'Finish your profile details before applying.' },
  only_freelancers_can_save: { kind: 'permission_denied', message: 'Only freelancer accounts can save jobs.' },
  only_freelancers_can_report: { kind: 'permission_denied', message: 'Only freelancer accounts can report a job.' },
  saved_jobs_limit: { kind: 'validation', message: 'You have saved the maximum number of jobs. Remove some first.' },
  already_reported: { kind: 'conflict', message: 'You have already reported this and it is still being looked at. Thank you.' },
  invalid_reason: { kind: 'validation', message: 'Choose a reason for the report.' },
  invalid_category: { kind: 'validation', message: 'Choose what best describes the problem.' },
  report_limit: { kind: 'rate_limited', message: 'You have sent several reports today. Please try again tomorrow.' },
  cannot_report_self: { kind: 'validation', message: 'You cannot report yourself.' },
  only_companies_can_report_applicants: { kind: 'permission_denied', message: 'Only the company that received an application can report that applicant.' },
  note_required: { kind: 'validation', message: 'Write a note of at least 5 characters.' },
  rationale_required: { kind: 'validation', message: 'Write a rationale of at least 10 characters. It is kept in the internal history.' },
  outcome_required: { kind: 'validation', message: 'Choose one of the recorded outcomes.' },
  invalid_transition: { kind: 'conflict', message: 'That step is not available for this report in its current state.' },
  only_companies_can_post: { kind: 'permission_denied', message: 'Only company accounts can post jobs.' },
  remote_city_conflict: { kind: 'validation', message: 'A remote job should not also name a city. Choose one.' },
  skill_conflict: { kind: 'validation', message: 'A skill cannot be both required and preferred.' },
  job_incomplete: { kind: 'validation', message: 'Some details are missing or conflict. Check the list on the preview step.' },
  title_required: { kind: 'validation', message: 'Give the job a title of at least 5 characters.' },
  required_skill_missing: { kind: 'validation', message: 'Choose at least one required skill from the list.' },
  reason_required: { kind: 'validation', message: 'Tell applicants why you are changing this (at least 5 characters).' },
  field_not_revisable: { kind: 'validation', message: 'That detail cannot be changed once people have applied. Close the job and post a new one.' },
  no_changes: { kind: 'validation', message: 'Nothing was changed.' },
  deadline_cannot_be_shortened: { kind: 'validation', message: 'The deadline can be extended, not shortened, once people have applied.' },
  deadline_must_be_in_the_future: { kind: 'validation', message: 'The application deadline must be in the future.' },
  'job terms are locked once applications exist': { kind: 'conflict', message: 'People have already applied, so these terms are locked. You can record a change to the scope, or close the job and post a new one.' },
  'job scope changes must be recorded as a revision': { kind: 'conflict', message: 'People have already applied, so scope changes must be recorded with a reason.' },
  profile_item_limit: { kind: 'validation', message: 'You have reached the limit for this section. Remove something first.' },
  invalid_items: { kind: 'validation', message: 'Those items could not be reordered. Refresh and try again.' },
  only_freelancers_can_edit_profile: { kind: 'permission_denied', message: 'Only freelancer accounts can edit a freelancer profile.' },
  only_companies_can_register: { kind: 'permission_denied', message: 'Only company accounts can set up a company.' },
};

// Supabase Auth (GoTrue) error codes -> friendly, fixed messages. The raw
// message is never forwarded (it can echo the e-mail address).
const AUTH: Record<string, { kind: AppErrorKind; message: string; field?: 'email' | 'password' }> = {
  invalid_credentials: { kind: 'auth', message: 'Incorrect email or password.' },
  email_not_confirmed: { kind: 'auth', message: 'Please verify your email first. Check your inbox for the link.' },
  user_already_exists: { kind: 'conflict', message: 'An account with this email already exists. Try logging in instead.', field: 'email' },
  email_exists: { kind: 'conflict', message: 'An account with this email already exists. Try logging in instead.', field: 'email' },
  weak_password: { kind: 'validation', message: 'Choose a stronger password (at least 8 characters, with letters and numbers).', field: 'password' },
  same_password: { kind: 'validation', message: 'Choose a password different from your current one.', field: 'password' },
  validation_failed: { kind: 'validation', message: 'Please check your details and try again.' },
  email_address_invalid: { kind: 'validation', message: 'Please enter a valid email address.', field: 'email' },
  over_request_rate_limit: { kind: 'rate_limited', message: 'Too many attempts. Please wait a few minutes and try again.' },
  over_email_send_rate_limit: { kind: 'rate_limited', message: 'Too many emails were requested. Please wait a few minutes and try again.' },
  signup_disabled: { kind: 'permission_denied', message: 'Sign-up is currently unavailable.' },
  email_provider_disabled: { kind: 'permission_denied', message: 'Email sign-in is currently unavailable.' },
  session_expired: { kind: 'auth', message: 'Your session has expired. Please log in again.' },
  session_not_found: { kind: 'auth', message: 'Your session has expired. Please log in again.' },
  refresh_token_not_found: { kind: 'auth', message: 'Your session has expired. Please log in again.' },
  refresh_token_already_used: { kind: 'auth', message: 'Your session has expired. Please log in again.' },
  bad_jwt: { kind: 'auth', message: 'Your session has expired. Please log in again.' },
  user_not_found: { kind: 'auth', message: 'Your session has expired. Please log in again.' },
};
const GENERIC: Record<AppErrorKind, string> = {
  network: 'Connection problem. Check your connection and try again.',
  permission_denied: 'You do not have access to this.',
  not_found: 'We could not find what you were looking for.',
  conflict: 'That action conflicts with the current state. Please refresh and try again.',
  validation: 'Some of the information is not valid. Please check it and try again.',
  auth: 'Your session has expired. Please log in again.',
  rate_limited: 'Too many attempts. Please wait a few minutes and try again.',
  unknown: 'Something went wrong. Please try again.',
};

type LooseError = { code?: unknown; message?: unknown; name?: unknown; status?: unknown };

function asLoose(e: unknown): LooseError {
  return typeof e === 'object' && e !== null ? (e as LooseError) : {};
}

/**
 * Convert anything thrown/returned by the Supabase client into an AppError.
 * The raw error is inspected (never forwarded) to choose a kind and code.
 */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const e = asLoose(error);
  const code = typeof e.code === 'string' ? e.code : '';
  const message = typeof e.message === 'string' ? e.message : '';
  const name = typeof e.name === 'string' ? e.name : '';

  // Our own fixed tokens (message starts with the token, no data follows).
  const token = Object.keys(KNOWN).find((t) => message === t || message.startsWith(`${t} `));
  if (token) {
    const known = KNOWN[token]!;
    return new AppError(known.kind, known.message, token);
  }

  const auth = AUTH[code];
  if (auth) return new AppError(auth.kind, auth.message, code, auth.field ?? null);
  if (name === 'AuthSessionMissingError') return new AppError('auth', GENERIC.auth, 'session_missing');

  if (name === 'AuthRetryableFetchError' || /network request failed|failed to fetch|fetch failed|networkerror/i.test(message)) {
    return new AppError('network', GENERIC.network, 'network');
  }
  // An expired/invalid JWT (401, PGRST301/303) means the SESSION is no longer valid: log in again.
  if (code === 'PGRST301' || code === 'PGRST303' || e.status === 401) {
    return new AppError('auth', GENERIC.auth, code || 'unauthorized');
  }
  if (code === '42501' || code === 'PGRST302' || e.status === 403) {
    return new AppError('permission_denied', GENERIC.permission_denied, code || 'forbidden');
  }
  if (code === 'P0002' || code === 'PGRST116' || code === 'PGRST205' || e.status === 404) {
    return new AppError('not_found', GENERIC.not_found, code || 'not_found');
  }
  if (code === '23505' || code === '23503') return new AppError('conflict', GENERIC.conflict, code);
  if (code === '23514' || code === '22023' || code === '22P02' || code === '23502') {
    return new AppError('validation', GENERIC.validation, code);
  }
  return new AppError('unknown', GENERIC.unknown, code || null);
}

/**
 * Development-only diagnostics. Logs ONLY the scope, kind and code: never the
 * raw message, which may contain row values, PAN/GSTIN, phone, email or paths.
 */
export function logSafe(scope: string, error: unknown): void {
  if (!__DEV__) return;
  const err = toAppError(error);
  console.warn(`[${scope}] ${err.kind}${err.code ? ` (${err.code})` : ''}`);
}
