import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { ApplicationStatus } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

// Application writes are RPC-only on the server (no direct table writes), so
// every mutation here calls a reviewed function that re-checks role, ownership
// and state in the database.

export type ApplicationSummary = {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  createdAt: string;
  viewedAt: string | null;
};

const MAX_LIST = 100;

function requireUuid(value: string, code: string): void {
  if (!isUuid(value)) throw new AppError('validation', 'That item could not be found.', code);
}

/** The signed-in freelancer's own applications, newest first. */
export async function listMyApplications(limit = 50): Promise<ApplicationSummary[]> {
  try {
    const uid = await getCurrentUserId();
    if (!uid) return [];
    const { data, error } = await getSupabase()
      .from('applications')
      .select('id, job_id, status, created_at, viewed_at')
      .eq('freelancer_id', uid)
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(Math.trunc(limit), 1), MAX_LIST));
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      jobId: r.job_id,
      status: r.status,
      createdAt: r.created_at,
      viewedAt: r.viewed_at,
    }));
  } catch (e) {
    logSafe('applications.listMine', e);
    throw toAppError(e);
  }
}

/**
 * Apply to a job. The server enforces: freelancer role, job open + deadline,
 * verification gate, CV present, one application per job (duplicates raise
 * `already_applied`), and builds the immutable profile/CV snapshot.
 */
export async function applyToJob(jobId: string, note?: string): Promise<string> {
  requireUuid(jobId, 'bad_job_id');
  const trimmed = note?.trim();
  if (trimmed && trimmed.length > 1000) {
    throw new AppError('validation', 'Your note is too long (maximum 1000 characters).', 'note_length');
  }
  try {
    const { data, error } = await getSupabase().rpc('apply_to_job', {
      p_job_id: jobId,
      ...(trimmed ? { p_note: trimmed } : {}),
    });
    if (error) throw error;
    return data;
  } catch (e) {
    logSafe('applications.apply', e);
    throw toAppError(e);
  }
}

/** Company: first authorised open of an application (applied -> viewed, once). */
export async function openApplication(applicationId: string): Promise<ApplicationStatus> {
  requireUuid(applicationId, 'bad_application_id');
  try {
    const { data, error } = await getSupabase().rpc('open_application', { p_application_id: applicationId });
    if (error) throw error;
    return data;
  } catch (e) {
    logSafe('applications.open', e);
    throw toAppError(e);
  }
}

/** Company: shortlist or reject. `reason` is visible to the applicant. Hiring uses hireApplicant. */
export async function updateApplicationStatus(
  applicationId: string,
  to: Extract<ApplicationStatus, 'shortlisted' | 'rejected'>,
  reason?: string,
): Promise<ApplicationStatus> {
  requireUuid(applicationId, 'bad_application_id');
  try {
    const { data, error } = await getSupabase().rpc('update_application_status', {
      p_application_id: applicationId,
      p_to: to,
      ...(reason?.trim() ? { p_reason: reason.trim().slice(0, 500) } : {}),
    });
    if (error) throw error;
    return data;
  } catch (e) {
    logSafe('applications.updateStatus', e);
    throw toAppError(e);
  }
}

/** Company: atomic hire; returns the project id (a retry returns the same project). */
export async function hireApplicant(applicationId: string): Promise<string> {
  requireUuid(applicationId, 'bad_application_id');
  try {
    const { data, error } = await getSupabase().rpc('hire_applicant', { p_application_id: applicationId });
    if (error) throw error;
    return data;
  } catch (e) {
    logSafe('applications.hire', e);
    throw toAppError(e);
  }
}
