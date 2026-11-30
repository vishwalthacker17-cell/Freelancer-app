// GST verification client. The GSTIN is NEVER sent from here: the `verify-gst`
// Edge Function reads it from the owner's private record on the server and passes
// it only to the approved verification adapter. The client sends the action and the
// consent notice version, nothing else. No provider credentials exist in the client.
import { getMyCompany, type CompanyVerification } from './companyRepository';
import { GST_NOTICE_VERSION, type PanMode } from '@/shared/content/privacy';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';

export type GstInfo = {
  mode: PanMode;
  /** false when the function could not be reached (treated as "unavailable", never as success). */
  reachable: boolean;
};

const FUNCTION = 'verify-gst';

async function errorCode(err: unknown): Promise<string | null> {
  try {
    const ctx = (err as { context?: Response }).context;
    const body: unknown = ctx ? await ctx.json() : null;
    if (typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string') return body.code;
  } catch {
    // ignore
  }
  return null;
}

/** Asks the server what it can do. Any failure means "unavailable": it never implies success. */
export async function getGstInfo(): Promise<GstInfo> {
  try {
    const { data, error } = await getSupabase().functions.invoke(FUNCTION, { body: { action: 'status' } });
    if (error) throw error;
    const mode = (data as { mode?: unknown } | null)?.mode;
    return { mode: mode === 'sandbox' || mode === 'provider' ? mode : 'unavailable', reachable: true };
  } catch (e) {
    logSafe('gst.mode', e);
    return { mode: 'unavailable', reachable: false };
  }
}

/** Current stored verification state, from the owner-only `my_company()` record. */
export async function getGstStatus(): Promise<CompanyVerification> {
  const company = await getMyCompany();
  if (!company) throw new AppError('not_found', 'Set up your company details first.', 'no_company');
  return company.verification;
}

/** Provider not available: record the honest "unavailable" state. Nothing is sent anywhere. */
export async function deferGst(): Promise<CompanyVerification> {
  try {
    const { error } = await getSupabase().functions.invoke(FUNCTION, { body: { action: 'defer' } });
    if (error) throw error;
    return await getGstStatus();
  } catch (e) {
    logSafe('gst.defer', e);
    throw toAppError(e);
  }
}

const SERVER_CODES: Record<string, AppError> = {
  format_invalid: new AppError('validation', 'The saved GSTIN does not look right. Fix it in your company details, then try again.', 'gst_format'),
  gstin_missing: new AppError('validation', 'Add your GSTIN in your company details first.', 'gst_missing'),
  no_company: new AppError('not_found', 'Set up your company details first.', 'no_company'),
  consent_required: new AppError('validation', 'Please accept the notice before submitting.', 'gst_consent'),
  rate_limited: new AppError('rate_limited', 'Too many attempts. Please wait an hour before trying again.', 'gst_rate_limited'),
  not_available: new AppError('conflict', 'GST verification is not available right now. Nothing was submitted.', 'gst_not_available'),
  bad_request: new AppError('validation', 'We could not process that request.', 'gst_bad_request'),
};

/**
 * Requests verification of the saved GSTIN. Needs the user's explicit consent (the notice
 * version they accepted is sent and checked server-side). A network/server failure is
 * reported as an error and NEVER as success: the stored state is re-read afterwards.
 */
export async function submitGst(consentAccepted: boolean): Promise<CompanyVerification> {
  if (!consentAccepted) throw SERVER_CODES.consent_required!;
  try {
    const { error } = await getSupabase().functions.invoke(FUNCTION, { body: { action: 'verify', consentVersion: GST_NOTICE_VERSION } });
    if (error) {
      const code = await errorCode(error);
      if (code && SERVER_CODES[code]) throw SERVER_CODES[code];
      throw error;
    }
    return await getGstStatus();
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('gst.submit', e);
    const err = toAppError(e);
    throw err.kind === 'unknown' || err.kind === 'network'
      ? new AppError('network', 'The verification service could not be reached. Nothing was marked as verified. Please try again later.', 'gst_unreachable')
      : err;
  }
}
