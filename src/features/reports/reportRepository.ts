// Reports and the moderator workflow. Authorisation lives in the database: submitting needs a real relationship to the target,
// the reported side can never read a report, and every moderation function returns `not_found` to anyone who is not a moderator.
// Nothing here logs report text, rationale or names.
import { parseDetail, parseMyReports, parseQueue, parseSubmitResult, targetTypeOf, validateReport, type MyReport, type Outcome, type Queue, type ReportDetail, type ReportState, type TargetKind } from './reportModel';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { isUuid } from '@/lib/validation';

async function guard<T>(tag: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe(tag, e);
    throw toAppError(e);
  }
}
const need = (id: string, what: string): void => {
  if (!isUuid(id)) throw new AppError('not_found', `We could not find that ${what}.`, 'bad_id');
};

/** The target id is a job id, company id, application id or project id depending on `kind`: never a user id. */
export async function submitReport(kind: TargetKind, id: string, category: string, details: string): Promise<{ id: string; reference: string }> {
  need(id, 'item');
  const problem = validateReport(category, targetTypeOf(kind), details);
  if (problem) throw new AppError('validation', problem, 'report_invalid');
  const args = { p_category: category, ...(details.trim() ? { p_details: details.trim().slice(0, 1000) } : {}) };
  return guard('reports.submit', async () => {
    const rpc = getSupabase().rpc.bind(getSupabase());
    const { data, error } =
      kind === 'job' ? await rpc('report_job', { p_job_id: id, ...args })
      : kind === 'company' ? await rpc('report_company', { p_company_id: id, ...args })
      : kind === 'applicant' ? await rpc('report_applicant', { p_application_id: id, ...args })
      : await rpc('report_project_party', { p_project_id: id, ...args });
    if (error) throw error;
    const parsed = parseSubmitResult(data);
    if (!parsed) throw new AppError('unknown', 'Your report may not have been saved. Please check Your reports before trying again.', 'bad_response');
    return parsed;
  });
}

export const listMyReports = (): Promise<MyReport[]> =>
  guard('reports.mine', async () => {
    const { data, error } = await getSupabase().rpc('list_my_reports');
    if (error) throw error;
    return parseMyReports(data);
  });

// ---- moderators ---------------------------------------------------------------------------------------------------------------------------
export const listReports = (state: ReportState | null, offset = 0): Promise<Queue> =>
  guard('moderation.list', async () => {
    const { data, error } = await getSupabase().rpc('list_reports', { ...(state ? { p_state: state } : {}), p_limit: 25, p_offset: Math.max(0, Math.trunc(offset)) });
    if (error) throw error;
    return parseQueue(data);
  });

export const getReport = (id: string): Promise<ReportDetail> => {
  need(id, 'report');
  return guard('moderation.get', async () => {
    const { data, error } = await getSupabase().rpc('get_report', { p_id: id });
    if (error) throw error;
    const parsed = parseDetail(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that report.', 'bad_response');
    return parsed;
  });
};

export const startReview = (id: string): Promise<void> => {
  need(id, 'report');
  return guard('moderation.start', async () => {
    const { error } = await getSupabase().rpc('moderator_start_review', { p_id: id });
    if (error) throw error;
  });
};

export const addNote = (id: string, note: string): Promise<void> => {
  need(id, 'report');
  return guard('moderation.note', async () => {
    const { error } = await getSupabase().rpc('moderator_add_note', { p_id: id, p_note: note.trim() });
    if (error) throw error;
  });
};

export const resolveReport = (id: string, decision: 'actioned' | 'dismissed', outcome: Outcome | null, rationale: string): Promise<void> => {
  need(id, 'report');
  return guard('moderation.resolve', async () => {
    const { error } = await getSupabase().rpc('moderator_resolve_report', { p_id: id, p_decision: decision, p_outcome: (outcome ?? null) as never, p_rationale: rationale.trim() });
    if (error) throw error;
  });
};
