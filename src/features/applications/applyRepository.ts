// Freelancer-side apply, save, report and Job Offers calls. Every rule that matters is
// re-checked by the database at the moment of the call (job open and unexpired, duplicate,
// PAN policy, CV, profile); the UI only explains. The client can never set a status: an
// application is created by `apply_to_job` as "applied" and changed only by the company.
import {
  parseApplicationPreview,
  parseOfferDetail,
  parseOfferList,
  parseSavedList,
  type ApplicationPreview,
  type OfferDetail,
  type OfferList,
  type SavedList,
} from './applyModel';
import { applyToJob } from './applicationsRepository';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { isUuid } from '@/lib/validation';

export const PAGE_SIZE = 20;
const need = (id: string, code: string) => {
  if (!isUuid(id)) throw new AppError('not_found', 'We could not find that.', code);
};

export async function getApplicationPreview(jobId: string): Promise<ApplicationPreview> {
  need(jobId, 'bad_job_id');
  try {
    const { data, error } = await getSupabase().rpc('application_preview', { p_job_id: jobId });
    if (error) throw error;
    const parsed = parseApplicationPreview(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that job.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('apply.preview', e);
    throw toAppError(e);
  }
}

/** Sends the application (server re-checks everything) and returns the new application id. */
export async function submitApplication(jobId: string, note: string): Promise<string> {
  need(jobId, 'bad_job_id');
  return applyToJob(jobId, note);
}

export async function saveJob(jobId: string): Promise<void> {
  need(jobId, 'bad_job_id');
  try {
    const { error } = await getSupabase().rpc('save_job', { p_job_id: jobId });
    if (error) throw error;
  } catch (e) {
    logSafe('saved.save', e);
    throw toAppError(e);
  }
}

export async function unsaveJob(jobId: string): Promise<void> {
  need(jobId, 'bad_job_id');
  try {
    const { error } = await getSupabase().rpc('unsave_job', { p_job_id: jobId });
    if (error) throw error;
  } catch (e) {
    logSafe('saved.unsave', e);
    throw toAppError(e);
  }
}

export async function listSavedJobs(offset = 0): Promise<SavedList> {
  try {
    const { data, error } = await getSupabase().rpc('list_saved_jobs', { p_limit: PAGE_SIZE, p_offset: Math.max(0, Math.trunc(offset)) });
    if (error) throw error;
    const parsed = parseSavedList(data);
    if (!parsed) throw new AppError('unknown', 'We could not load your saved jobs.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('saved.list', e);
    throw toAppError(e);
  }
}

export async function listMyOffers(offset = 0): Promise<OfferList> {
  try {
    const { data, error } = await getSupabase().rpc('list_my_applications', { p_limit: PAGE_SIZE, p_offset: Math.max(0, Math.trunc(offset)) });
    if (error) throw error;
    const parsed = parseOfferList(data);
    if (!parsed) throw new AppError('unknown', 'We could not load your applications.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('offers.list', e);
    throw toAppError(e);
  }
}

export async function getMyOffer(applicationId: string): Promise<OfferDetail> {
  need(applicationId, 'bad_application_id');
  try {
    const { data, error } = await getSupabase().rpc('get_my_application', { p_application_id: applicationId });
    if (error) throw error;
    const parsed = parseOfferDetail(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that application.', 'bad_response');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('offers.get', e);
    throw toAppError(e);
  }
}

export type CompanyProfileView = {
  id: string; name: string; description: string; website: string; city: string; sizeBand: string; badge: string; logoPath: string | null; socialLinks: string[]; industryId: number | null;
};

/** The public company page: only the public-able columns (never GSTIN, phone, e-mail or address). */
export async function getPublicCompany(companyId: string): Promise<CompanyProfileView> {
  need(companyId, 'bad_company_id');
  try {
    const { data, error } = await getSupabase()
      .from('company_public')
      .select('id, name, description, industry_id, website, logo_path, size_band, business_city, verification_badge, social_links')
      .eq('id', companyId)
      .maybeSingle();
    if (error) throw error;
    if (!data?.id) throw new AppError('not_found', 'We could not find that company.', 'company_missing');
    return {
      id: data.id, name: data.name ?? 'Company', description: data.description ?? '', website: data.website ?? '', city: data.business_city ?? '', sizeBand: data.size_band ?? '',
      badge: data.verification_badge ?? 'not_verified', logoPath: data.logo_path, socialLinks: data.social_links ?? [], industryId: data.industry_id,
    };
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('company.public', e);
    throw toAppError(e);
  }
}
