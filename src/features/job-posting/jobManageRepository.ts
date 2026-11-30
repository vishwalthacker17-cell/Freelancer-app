// Company-side job management. Every call goes through a reviewed database function
// that re-checks that the caller owns the company that owns the job (others get
// `not_found`), enforces the publish gate and the lock on terms applicants saw.
// Nothing here trusts the UI: hiding a button never grants or removes a permission.
import { parseJobList, parseMyJob, type JobList, type JobState, type MyJob } from './jobModel';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { isUuid } from '@/lib/validation';

export const PAGE_SIZE = 25;

export type RoleOption = { id: number; name: string };

/** Roles of one industry from the shared taxonomy (the same tables the freelancer filters use). */
export async function listRoles(industryId: number): Promise<RoleOption[]> {
  try {
    const { data, error } = await getSupabase().from('job_roles').select('id, name').eq('industry_id', industryId).eq('active', true).order('name');
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, name: r.name }));
  } catch (e) {
    logSafe('jobs.roles', e);
    throw toAppError(e);
  }
}

export async function listMyJobs(opts: { state?: JobState | null; offset?: number } = {}): Promise<JobList> {
  try {
    const { data, error } = await getSupabase().rpc('list_my_jobs', {
      ...(opts.state ? { p_state: opts.state } : {}),
      p_limit: PAGE_SIZE,
      p_offset: Math.max(0, Math.trunc(opts.offset ?? 0)),
    });
    if (error) throw error;
    const parsed = parseJobList(data);
    if (!parsed) throw new AppError('unknown', 'We could not load your posts.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('jobs.list', e);
    throw toAppError(e);
  }
}

export async function getMyJob(jobId: string): Promise<MyJob> {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  try {
    const { data, error } = await getSupabase().rpc('get_my_job', { p_job_id: jobId });
    if (error) throw error;
    const parsed = parseMyJob(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that job.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('jobs.get', e);
    throw toAppError(e);
  }
}

/**
 * Creates (jobId = null) or updates a draft, or an open job nobody applied to, together
 * with its skills. `requestId` makes a retried create return the same draft.
 */
export async function saveJobDraft(args: {
  jobId: string | null;
  data: Record<string, unknown>;
  required: string[];
  preferred: string[];
  requestId?: string;
}): Promise<string> {
  if (args.jobId !== null && !isUuid(args.jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  if (![...args.required, ...args.preferred].every(isUuid)) throw new AppError('validation', 'Choose skills from the list.', 'bad_skill');
  try {
    const { data, error } = await getSupabase().rpc('save_job_draft', {
      p_job_id: args.jobId,
      p_data: args.data as never,
      p_required: args.required,
      p_preferred: args.preferred,
      ...(args.requestId ? { p_client_request_id: args.requestId } : {}),
    });
    if (error) throw error;
    return data;
  } catch (e) {
    logSafe('jobs.save', e); // never logs the job text
    throw toAppError(e);
  }
}

/** Explicit publish. The server re-checks ownership, completeness, the deadline and the verification policy. */
export async function publishJob(jobId: string): Promise<void> {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  try {
    const { error } = await getSupabase().rpc('publish_job', { p_job_id: jobId });
    if (error) throw error;
  } catch (e) {
    logSafe('jobs.publish', e);
    throw toAppError(e);
  }
}

export async function closeJob(jobId: string): Promise<void> {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  try {
    const { error } = await getSupabase().rpc('close_job', { p_job_id: jobId });
    if (error) throw error;
  } catch (e) {
    logSafe('jobs.close', e);
    throw toAppError(e);
  }
}

/** Records a change to the scope of a job people already applied to (who, what, why; applicants are told). */
export async function reviseJobScope(jobId: string, changes: Record<string, unknown>, reason: string): Promise<number> {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  try {
    const { data, error } = await getSupabase().rpc('revise_job_scope', { p_job_id: jobId, p_changes: changes as never, p_reason: reason.trim() });
    if (error) throw error;
    return data;
  } catch (e) {
    logSafe('jobs.revise', e);
    throw toAppError(e);
  }
}

/** Drafts only (RLS refuses anything else, and anyone else's). */
export async function deleteDraft(jobId: string): Promise<void> {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  try {
    const { error } = await getSupabase().from('jobs').delete().eq('id', jobId).eq('state', 'draft');
    if (error) throw error;
  } catch (e) {
    logSafe('jobs.deleteDraft', e);
    throw toAppError(e);
  }
}
