// PAN verification client. The raw PAN:
//   * is held only in the form's memory by the caller;
//   * is sent ONLY in the JSON body of a POST to the authenticated `verify-pan`
//     Edge Function over TLS (never in a URL, query string, header or storage);
//   * is never logged, never stored in a table, auth metadata, browser storage,
//     analytics or crash context, and is not returned by the server.
// No provider credentials exist in the client. The server decides what is possible.
import { normalisePan, validatePanInput } from './validation';
import { PAN_NOTICE_VERSION, type PanMode } from '@/shared/content/privacy';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { VerificationState } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';

export type PanStatus = {
  state: VerificationState;
  provider: string | null;
  isDemo: boolean;
};

export type VerifierInfo = {
  mode: PanMode;
  /** false when the function could not be reached (treated as "unavailable"). */
  reachable: boolean;
};

const FUNCTION = 'verify-pan';

/** Current stored state (own row only; no reference/consent/result details are readable). */
export async function getPanStatus(): Promise<PanStatus> {
  try {
    const uid = await getCurrentUserId();
    if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
    const { data, error } = await getSupabase()
      .from('freelancer_verifications')
      .select('state, provider, is_demo')
      .eq('freelancer_id', uid)
      .maybeSingle();
    if (error) throw error;
    return { state: data?.state ?? 'not_started', provider: data?.provider ?? null, isDemo: data?.is_demo ?? false };
  } catch (e) {
    logSafe('verification.status', e);
    throw toAppError(e);
  }
}

async function errorCode(err: unknown): Promise<string | null> {
  // FunctionsHttpError exposes the Response; read only our fixed `code`.
  try {
    const ctx = (err as { context?: Response }).context;
    const body: unknown = ctx ? await ctx.json() : null;
    if (typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string') return body.code;
  } catch {
    // ignore
  }
  return null;
}

/** Asks the server what it can do (never trusts the client to decide). Failure = unavailable. */
export async function getVerifierInfo(): Promise<VerifierInfo> {
  try {
    const { data, error } = await getSupabase().functions.invoke(FUNCTION, { body: { action: 'status' } });
    if (error) throw error;
    const mode = (data as { mode?: unknown } | null)?.mode;
    return { mode: mode === 'sandbox' || mode === 'provider' ? mode : 'unavailable', reachable: true };
  } catch (e) {
    logSafe('verification.mode', e);
    return { mode: 'unavailable', reachable: false };
  }
}

/** Provider not available: record the honest "unavailable" state. No PAN is involved. */
export async function deferVerification(): Promise<PanStatus> {
  try {
    const { error } = await getSupabase().functions.invoke(FUNCTION, { body: { action: 'defer' } });
    if (error) throw error;
    return await getPanStatus();
  } catch (e) {
    logSafe('verification.defer', e);
    throw toAppError(e);
  }
}

const SERVER_CODES: Record<string, AppError> = {
  format_invalid: new AppError('validation', 'This does not look like a PAN. It has 5 letters, 4 digits, then 1 letter.', 'pan_format'),
  consent_required: new AppError('validation', 'Please accept the notice before submitting.', 'pan_consent'),
  rate_limited: new AppError('rate_limited', 'Too many attempts. Please wait an hour before trying again.', 'pan_rate_limited'),
  not_available: new AppError('conflict', 'Verification is not available right now.', 'pan_not_available'),
  bad_request: new AppError('validation', 'We could not process that request.', 'pan_bad_request'),
};

/**
 * Sends the PAN for verification. Requires the user's explicit consent (the notice
 * version they accepted is sent and checked server-side). Returns the stored state.
 */
export async function submitPan(pan: string, consentAccepted: boolean): Promise<PanStatus> {
  if (!consentAccepted) throw SERVER_CODES.consent_required!;
  const problem = validatePanInput(pan);
  if (problem) throw new AppError('validation', problem, 'pan_format');
  try {
    const { error } = await getSupabase().functions.invoke(FUNCTION, {
      body: { action: 'verify', pan: normalisePan(pan), consentVersion: PAN_NOTICE_VERSION },
    });
    if (error) {
      const code = await errorCode(error);
      if (code && SERVER_CODES[code]) throw SERVER_CODES[code];
      throw error;
    }
    return await getPanStatus();
  } catch (e) {
    // Never log: the raw error could contain request data.
    if (e instanceof AppError) throw e;
    logSafe('verification.submit', e);
    throw toAppError(e);
  }
}
