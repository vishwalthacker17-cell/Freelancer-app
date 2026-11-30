// Employer-side reads of applicants. Authorisation lives in the database: the two
// functions below return `not_found` unless the caller is the company that OWNS the
// job (company owner only; there are no team accounts), so this module cannot be used
// to browse candidates who did not apply. Short-lived (60 s) signed links are created
// for the submitted CV and portfolio files; links and storage references are used
// immediately and are never stored, logged, shown or put in a route.
import { parseApplicantDetail, parseApplicantList, type ApplicantDetail, type ApplicantList, type ApplicationStatusName } from './applicantDetail';
import { openApplication } from '@/features/applications/applicationsRepository';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { getMyCompany } from '@/features/company-profile/companyRepository';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

export const PAGE_SIZE = 25;

export async function listJobApplicants(jobId: string, opts: { status?: ApplicationStatusName | null; offset?: number } = {}): Promise<ApplicantList> {
  if (!isUuid(jobId)) throw new AppError('not_found', 'We could not find that job.', 'bad_job_id');
  try {
    const { data, error } = await getSupabase().rpc('list_job_applicants', {
      p_job_id: jobId,
      ...(opts.status ? { p_status: opts.status } : {}),
      p_limit: PAGE_SIZE,
      p_offset: Math.max(0, Math.trunc(opts.offset ?? 0)),
    });
    if (error) throw error;
    const parsed = parseApplicantList(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that job.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('applicants.list', e);
    throw toAppError(e);
  }
}

/**
 * Opens an application: the first authorised open records "Viewed" (once), then the
 * detail is read. A forbidden or unknown id fails identically with `not_found`.
 */
export async function openApplicantDetail(applicationId: string): Promise<ApplicantDetail> {
  if (!isUuid(applicationId)) throw new AppError('not_found', 'We could not find that application.', 'bad_application_id');
  await openApplication(applicationId);
  return getApplicantDetail(applicationId);
}

export async function getApplicantDetail(applicationId: string): Promise<ApplicantDetail> {
  if (!isUuid(applicationId)) throw new AppError('not_found', 'We could not find that application.', 'bad_application_id');
  try {
    const { data, error } = await getSupabase().rpc('get_applicant_detail', { p_application_id: applicationId });
    if (error) throw error;
    const parsed = parseApplicantDetail(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that application.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('applicants.detail', e);
    throw toAppError(e);
  }
}

export type LinkedProject = { id: string; state: string };

/** The project linked to a hired application (owning company only; null before hiring). */
export async function getApplicationProject(applicationId: string): Promise<LinkedProject | null> {
  if (!isUuid(applicationId)) throw new AppError('not_found', 'We could not find that application.', 'bad_application_id');
  try {
    const { data, error } = await getSupabase().rpc('get_application_project', { p_application_id: applicationId });
    if (error) throw error;
    const d = data as { id?: unknown; state?: unknown } | null;
    return d && typeof d.id === 'string' ? { id: d.id, state: typeof d.state === 'string' ? d.state : 'setup' } : null;
  } catch (e) {
    logSafe('applicants.project', e);
    throw toAppError(e);
  }
}

/** Moves the linked project from Setup to Active. The caller must have shown a confirmation first. */
export async function activateProject(projectId: string): Promise<void> {
  if (!isUuid(projectId)) throw new AppError('not_found', 'We could not find that project.', 'bad_project_id');
  try {
    const { error } = await getSupabase().rpc('set_project_state', { p_project_id: projectId, p_to: 'active' });
    if (error) throw error;
  } catch (e) {
    logSafe('applicants.activateProject', e);
    throw toAppError(e);
  }
}

// ---- private employer notes: owner-company-only table (RLS); freelancers have no access at all ------------------------------
export const NOTE_MAX = 2000;
export type EmployerNote = { id: string; body: string; createdAt: string };

export async function listEmployerNotes(applicationId: string): Promise<EmployerNote[]> {
  if (!isUuid(applicationId)) throw new AppError('not_found', 'We could not find that application.', 'bad_application_id');
  try {
    const { data, error } = await getSupabase()
      .from('employer_private_notes').select('id, body, created_at').eq('application_id', applicationId)
      .order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at }));
  } catch (e) {
    logSafe('applicants.notes.list', e);
    throw toAppError(e);
  }
}

export async function addEmployerNote(applicationId: string, body: string): Promise<void> {
  if (!isUuid(applicationId)) throw new AppError('not_found', 'We could not find that application.', 'bad_ids');
  const text = body.trim();
  if (!text) throw new AppError('validation', 'Write a note first.', 'note_empty');
  if (text.length > NOTE_MAX) throw new AppError('validation', `Notes can be up to ${NOTE_MAX} characters.`, 'note_length');
  try {
    const uid = await getCurrentUserId();
    if (!uid) throw new AppError('auth', 'Please sign in again.', 'no_session');
    const co = await getMyCompany(); // the caller's own company only
    if (!co) throw new AppError('permission_denied', 'Only the company that owns this job can add notes.', 'no_company');
    const { error } = await getSupabase().from('employer_private_notes').insert({ application_id: applicationId, company_id: co.id, author_id: uid, body: text });
    if (error) throw error;
  } catch (e) {
    logSafe('applicants.notes.add', e);
    throw toAppError(e);
  }
}

export async function deleteEmployerNote(noteId: string): Promise<void> {
  if (!isUuid(noteId)) throw new AppError('not_found', 'We could not find that note.', 'bad_note_id');
  try {
    const { error } = await getSupabase().from('employer_private_notes').delete().eq('id', noteId);
    if (error) throw error;
  } catch (e) {
    logSafe('applicants.notes.delete', e);
    throw toAppError(e);
  }
}

async function sign(bucket: 'cvs' | 'portfolio-private', ref: string | null, tag: string): Promise<string> {
  if (!ref) throw new AppError('permission_denied', 'This file is not available to you.', 'no_ref');
  try {
    const { data, error } = await getSupabase().storage.from(bucket).createSignedUrl(ref, 60);
    if (error || !data?.signedUrl) throw error ?? new AppError('not_found', 'That file could not be opened.', 'file_missing');
    return data.signedUrl;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe(tag, e); // never logs the reference
    throw toAppError(e);
  }
}

/** The exact CV submitted with this application (Storage re-checks that the company owns the job). */
export const getSubmittedCvUrl = (ref: string | null) => sign('cvs', ref, 'applicants.cvUrl');
export const getPortfolioMediaUrl = (ref: string | null) => sign('portfolio-private', ref, 'applicants.mediaUrl');
