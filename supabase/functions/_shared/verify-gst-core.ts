// Core of the `verify-gst` Edge Function: pure and dependency-injected (testable
// without Deno or a network; same code path in tests and production).
//
// Rules (docs/DATA_MODEL.md section 5, blueprint 8.5):
//  * the GSTIN is read from the company's PRIVATE record on the server: the
//    client never re-sends it; it is passed ONLY to the verifier adapter and
//    never to logs, audit events, consent records or the response;
//  * no verifier configured => nothing is sent anywhere;
//  * the adapter's returned identity is compared in memory with the submitted
//    company name; only BOOLEANS (legal_name_match, status_active) are stored;
//  * demo/sandbox results become `demo_verified` (is_demo = true), never `verified`;
//  * a provider error or timeout never produces a success state.
import {
  DEMO_GSTIN_FIXTURES,
  GST_NOTICE_VERSION,
  companyNamesMatch,
  isValidGstinFormat,
  normaliseGstin,
} from './gstin.ts';
import type { VerificationState, VerifierMode } from './pan.ts';

export type GstOutcome = {
  result: 'found' | 'not_found' | 'pending' | 'needs_support';
  /** Provider transaction/reference id (required for a real `verified`). */
  reference: string | null;
  /** Business name returned by the provider, used ONLY for the in-memory comparison. */
  legalName: string | null;
  /** Registration active flag from the provider, if supported. */
  active: boolean | null;
  failureCode: string | null;
};

/** Adapter boundary: the ONLY place a GSTIN may be sent (approved provider or sandbox). */
export interface GstVerifier {
  readonly name: string;
  verify(gstin: string): Promise<GstOutcome>;
}

export type GstVerificationWrite = {
  state: VerificationState;
  provider: string | null;
  provider_reference: string | null;
  is_demo: boolean;
  consent_id: string | null;
  result_meta: { legal_name_match?: boolean; status_active?: boolean } | null;
  failure_code: string | null;
  format_checked_at: string | null;
  submitted_at: string | null;
  verified_at: string | null;
};

export type CompanyRecord = { companyId: string; name: string; gstin: string | null; state: VerificationState };

export interface VerifyGstStore {
  getCompany(userId: string): Promise<CompanyRecord | null>;
  recordConsent(userId: string, noticeVersion: string, provider: string | null): Promise<string>;
  upsertVerification(companyId: string, fields: GstVerificationWrite): Promise<void>;
  countRecentAttempts(userId: string, sinceIso: string): Promise<number>;
  audit(userId: string, action: string, meta: Record<string, string | boolean>): Promise<void>;
}

export type VerifyGstDeps = {
  configuredMode: VerifierMode;
  verifier: GstVerifier | null;
  settings: { environment: string; allowDemoVerification: boolean };
  store: VerifyGstStore;
  now: () => Date;
  log: (event: string, fields?: Record<string, string | number | boolean>) => void;
};

export type VerifyGstRequest =
  | { action: 'status' }
  | { action: 'defer' }
  | { action: 'verify'; consentVersion: string };

export type VerifyGstResponse =
  | { ok: true; mode: VerifierMode; noticeVersion: string; state?: VerificationState; isDemo?: boolean }
  | {
      ok: false;
      code: 'bad_request' | 'no_company' | 'gstin_missing' | 'format_invalid' | 'consent_required' | 'rate_limited' | 'not_available';
      mode?: VerifierMode;
    };

const MAX_ATTEMPTS_PER_HOUR = 5;

export function effectiveGstMode(deps: Pick<VerifyGstDeps, 'configuredMode' | 'verifier' | 'settings'>): VerifierMode {
  const { configuredMode, verifier, settings } = deps;
  if (configuredMode === 'sandbox') {
    return verifier && settings.environment !== 'production' && settings.allowDemoVerification ? 'sandbox' : 'unavailable';
  }
  if (configuredMode === 'provider') return verifier ? 'provider' : 'unavailable';
  return 'unavailable';
}

const blank: GstVerificationWrite = {
  state: 'not_started',
  provider: null,
  provider_reference: null,
  is_demo: false,
  consent_id: null,
  result_meta: null,
  failure_code: null,
  format_checked_at: null,
  submitted_at: null,
  verified_at: null,
};

export async function handleVerifyGst(userId: string, req: VerifyGstRequest, deps: VerifyGstDeps): Promise<VerifyGstResponse> {
  const mode = effectiveGstMode(deps);
  const base = { mode, noticeVersion: GST_NOTICE_VERSION };
  if (req.action === 'status') return { ok: true, ...base };

  const company = await deps.store.getCompany(userId);
  if (!company) return { ok: false, code: 'no_company', mode };

  if (req.action === 'defer') {
    // Provider not configured: record the honest state WITHOUT sending anything.
    if (company.state === 'not_started') {
      await deps.store.upsertVerification(company.companyId, { ...blank, state: 'unavailable' });
      await deps.store.audit(userId, 'gst_verification_deferred', { state: 'unavailable' });
      return { ok: true, ...base, state: 'unavailable' };
    }
    return { ok: true, ...base, state: company.state };
  }

  // ---- action: verify -------------------------------------------------------------------------
  if (mode === 'unavailable' || !deps.verifier) {
    deps.log('gst_verify_not_available');
    return { ok: false, code: 'not_available', mode };
  }
  if (typeof req.consentVersion !== 'string') return { ok: false, code: 'bad_request', mode };
  if (!company.gstin) return { ok: false, code: 'gstin_missing', mode };
  const gstin = normaliseGstin(company.gstin);
  if (!isValidGstinFormat(gstin)) return { ok: false, code: 'format_invalid', mode };
  if (req.consentVersion !== GST_NOTICE_VERSION) return { ok: false, code: 'consent_required', mode };

  const nowDate = deps.now();
  const since = new Date(nowDate.getTime() - 60 * 60 * 1000).toISOString();
  if ((await deps.store.countRecentAttempts(userId, since)) >= MAX_ATTEMPTS_PER_HOUR) {
    deps.log('gst_verify_rate_limited');
    return { ok: false, code: 'rate_limited', mode };
  }
  if (company.state === 'verified') return { ok: true, ...base, state: 'verified', isDemo: false }; // never downgrade a real result

  const isDemo = mode === 'sandbox';
  const provider = deps.verifier.name;
  const nowIso = nowDate.toISOString();
  const consentId = await deps.store.recordConsent(userId, GST_NOTICE_VERSION, provider);

  // 1) The format check passed (server re-check). Not verification.
  await deps.store.upsertVerification(company.companyId, {
    ...blank,
    state: 'format_checked',
    provider,
    is_demo: isDemo,
    consent_id: consentId,
    format_checked_at: nowIso,
    submitted_at: nowIso,
  });

  // 2) The ONLY use of the GSTIN: the adapter.
  let outcome: GstOutcome;
  try {
    outcome = await deps.verifier.verify(gstin);
  } catch {
    deps.log('gst_verifier_error'); // never log the error object
    outcome = { result: 'needs_support', reference: null, legalName: null, active: null, failureCode: 'provider_error' };
  }

  // 3) Compare the returned identity with what the company submitted (in memory only).
  let state: VerificationState;
  let failureCode = outcome.failureCode;
  const meta: { legal_name_match?: boolean; status_active?: boolean } = {};
  if (typeof outcome.active === 'boolean') meta.status_active = outcome.active;

  switch (outcome.result) {
    case 'found': {
      if (outcome.active === false) {
        state = 'failed';
        failureCode = 'gstin_inactive';
      } else if (!outcome.legalName) {
        state = 'needs_support'; // cannot compare identities: never auto-verify
        failureCode = 'identity_not_returned';
      } else {
        const match = companyNamesMatch(outcome.legalName, company.name);
        meta.legal_name_match = match;
        if (!match) {
          state = 'failed';
          failureCode = 'name_mismatch';
        } else if (isDemo) {
          state = 'demo_verified';
          failureCode = null;
        } else if (outcome.reference) {
          state = 'verified';
          failureCode = null;
        } else {
          state = 'needs_support'; // a real verification without a provider reference is not acceptable
          failureCode = 'missing_reference';
        }
      }
      break;
    }
    case 'not_found':
      state = 'failed';
      failureCode = outcome.failureCode ?? 'gstin_not_found';
      break;
    case 'pending':
      state = 'pending';
      break;
    default:
      state = 'needs_support';
  }

  await deps.store.upsertVerification(company.companyId, {
    ...blank,
    state,
    provider,
    provider_reference: state === 'verified' ? outcome.reference : null,
    is_demo: isDemo,
    consent_id: consentId,
    result_meta: Object.keys(meta).length ? meta : null,
    failure_code: failureCode,
    format_checked_at: nowIso,
    submitted_at: nowIso,
    verified_at: state === 'verified' || state === 'demo_verified' ? nowIso : null,
  });
  await deps.store.audit(userId, 'gst_verification', { state, provider, is_demo: isDemo });
  deps.log('gst_verify_done', { state, demo: isDemo });
  return { ok: true, ...base, state, isDemo };
}

// ---- Adapters ---------------------------------------------------------------------------------

/** Demo/sandbox adapter: ONLY the synthetic fixtures in gstin.ts; anything else is refused locally. */
export const sandboxGstVerifier: GstVerifier = {
  name: 'demo-sandbox',
  verify(gstin: string): Promise<GstOutcome> {
    const f = DEMO_GSTIN_FIXTURES[gstin];
    if (!f) {
      return Promise.resolve({ result: 'not_found', reference: null, legalName: null, active: null, failureCode: 'sandbox_synthetic_values_only' });
    }
    return Promise.resolve({ result: f.result, reference: null, legalName: f.legalName, active: f.active, failureCode: null });
  },
};

/**
 * Placeholder for the approved production GST provider (decision D-07 pending:
 * no provider, contract, credentials or terms exist). Intentionally unimplemented.
 * It must use the provider's documented API only: never scrape the GST portal,
 * bypass CAPTCHA or simulate a government API.
 */
export function createGstProviderVerifier(): GstVerifier | null {
  return null;
}
