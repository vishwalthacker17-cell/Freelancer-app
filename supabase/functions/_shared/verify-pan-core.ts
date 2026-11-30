// Core logic of the `verify-pan` Edge Function: pure and dependency-injected so
// it can be tested without Deno or a network, and so the same code path is
// exercised in tests and in production.
//
// Privacy rules enforced here (docs/DATA_MODEL.md section 5, blueprint section 8):
//  * the raw PAN exists only in the `pan` request field and local variables;
//  * it is passed ONLY to the verifier adapter, never to the store, the audit
//    log, `log()` or the response;
//  * if no verifier is configured the PAN is not processed at all;
//  * only state, provider, reference, timestamps and an allow-listed result
//    are persisted.
import {
  DEMO_PAN_FIXTURES,
  PAN_NOTICE_VERSION,
  isValidPanFormat,
  normalisePan,
  type VerificationState,
  type VerifierMode,
} from './pan.ts';

export type VerifyOutcome = {
  state: 'verified' | 'failed' | 'pending' | 'needs_support';
  /** Provider transaction/reference id (required for a real `verified`). */
  reference: string | null;
  /** Allow-listed booleans only (pan_active, name_match, dob_match). */
  meta: Record<string, unknown> | null;
  failureCode: string | null;
};

/** Adapter boundary: the ONLY place a PAN may be sent (to an approved provider or the sandbox). */
export interface PanVerifier {
  readonly name: string;
  verify(pan: string): Promise<VerifyOutcome>;
}

export type VerificationWrite = {
  state: VerificationState;
  provider: string | null;
  provider_reference: string | null;
  is_demo: boolean;
  consent_id: string | null;
  result_meta: Record<string, boolean> | null;
  failure_code: string | null;
  format_checked_at: string | null;
  submitted_at: string | null;
  verified_at: string | null;
};

export interface VerifyPanStore {
  recordConsent(userId: string, noticeVersion: string, provider: string | null): Promise<string>;
  getState(userId: string): Promise<VerificationState | null>;
  upsertVerification(userId: string, fields: VerificationWrite): Promise<void>;
  countRecentAttempts(userId: string, sinceIso: string): Promise<number>;
  audit(userId: string, action: string, meta: Record<string, string | boolean>): Promise<void>;
}

export type VerifyPanDeps = {
  /** Mode requested by server configuration (not by the client). */
  configuredMode: VerifierMode;
  verifier: PanVerifier | null;
  settings: { environment: string; allowDemoVerification: boolean };
  store: VerifyPanStore;
  now: () => Date;
  /** Safe event logger: names and codes only, never request data. */
  log: (event: string, fields?: Record<string, string | number | boolean>) => void;
};

export type VerifyPanRequest =
  | { action: 'status' }
  | { action: 'defer' }
  | { action: 'verify'; pan: string; consentVersion: string };

export type VerifyPanResponse =
  | { ok: true; mode: VerifierMode; noticeVersion: string; state?: VerificationState; isDemo?: boolean }
  | {
      ok: false;
      code: 'bad_request' | 'format_invalid' | 'consent_required' | 'rate_limited' | 'not_available';
      mode?: VerifierMode;
    };

const MAX_ATTEMPTS_PER_HOUR = 5;
const RESULT_KEYS = ['pan_active', 'name_match', 'dob_match'] as const;

/** Server-controlled: the client cannot ask for a different mode. */
export function effectiveMode(deps: Pick<VerifyPanDeps, 'configuredMode' | 'verifier' | 'settings'>): VerifierMode {
  const { configuredMode, verifier, settings } = deps;
  if (configuredMode === 'sandbox') {
    // The sandbox is never available in production, even if misconfigured.
    return verifier && settings.environment !== 'production' && settings.allowDemoVerification ? 'sandbox' : 'unavailable';
  }
  if (configuredMode === 'provider') return verifier ? 'provider' : 'unavailable';
  return 'unavailable';
}

function sanitiseMeta(meta: Record<string, unknown> | null): Record<string, boolean> | null {
  if (!meta) return null;
  const out: Record<string, boolean> = {};
  for (const k of RESULT_KEYS) if (typeof meta[k] === 'boolean') out[k] = meta[k] as boolean;
  return Object.keys(out).length ? out : null;
}

const blank: VerificationWrite = {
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

export async function handleVerifyPan(userId: string, req: VerifyPanRequest, deps: VerifyPanDeps): Promise<VerifyPanResponse> {
  const mode = effectiveMode(deps);
  const base = { mode, noticeVersion: PAN_NOTICE_VERSION };

  if (req.action === 'status') return { ok: true, ...base };

  if (req.action === 'defer') {
    // Provider not configured: record the honest state WITHOUT any PAN.
    const current = await deps.store.getState(userId);
    if (current === 'not_started' || current === null) {
      await deps.store.upsertVerification(userId, { ...blank, state: 'unavailable' });
      await deps.store.audit(userId, 'pan_verification_deferred', { state: 'unavailable' });
    }
    return { ok: true, ...base, state: current && current !== 'not_started' ? current : 'unavailable' };
  }

  // ---- action: verify ---------------------------------------------------------------
  if (mode === 'unavailable' || !deps.verifier) {
    deps.log('pan_verify_not_available');
    return { ok: false, code: 'not_available', mode };
  }
  if (typeof req.pan !== 'string' || req.pan.length > 32 || typeof req.consentVersion !== 'string') {
    return { ok: false, code: 'bad_request', mode };
  }
  if (!isValidPanFormat(req.pan)) {
    return { ok: false, code: 'format_invalid', mode }; // nothing is stored for an invalid value
  }
  if (req.consentVersion !== PAN_NOTICE_VERSION) {
    return { ok: false, code: 'consent_required', mode };
  }

  const nowDate = deps.now();
  const since = new Date(nowDate.getTime() - 60 * 60 * 1000).toISOString();
  if ((await deps.store.countRecentAttempts(userId, since)) >= MAX_ATTEMPTS_PER_HOUR) {
    deps.log('pan_verify_rate_limited');
    return { ok: false, code: 'rate_limited', mode };
  }

  const current = await deps.store.getState(userId);
  if (current === 'verified') return { ok: true, ...base, state: 'verified', isDemo: false }; // never downgrade a real result

  const isDemo = mode === 'sandbox';
  const provider = deps.verifier.name;
  const nowIso = nowDate.toISOString();
  const consentId = await deps.store.recordConsent(userId, PAN_NOTICE_VERSION, provider);

  // 1) The format check passed (server-side re-check). Not identity verification.
  await deps.store.upsertVerification(userId, {
    ...blank,
    state: 'format_checked',
    provider,
    is_demo: isDemo,
    consent_id: consentId,
    format_checked_at: nowIso,
    submitted_at: nowIso,
  });

  // 2) The ONLY use of the raw PAN: the verifier adapter.
  let outcome: VerifyOutcome;
  try {
    outcome = await deps.verifier.verify(normalisePan(req.pan));
  } catch {
    // Never log the error object: it could echo the request.
    deps.log('pan_verifier_error');
    outcome = { state: 'needs_support', reference: null, meta: null, failureCode: 'provider_error' };
  }

  // 3) Map the outcome to the honest stored state.
  let state: VerificationState;
  let reference = outcome.reference;
  let failureCode = outcome.failureCode;
  if (outcome.state === 'verified') {
    if (isDemo) {
      state = 'demo_verified';
      reference = null;
    } else if (reference) {
      state = 'verified';
    } else {
      state = 'needs_support'; // a real verification without a provider reference is not acceptable
      failureCode = 'missing_reference';
    }
  } else {
    state = outcome.state;
  }

  await deps.store.upsertVerification(userId, {
    ...blank,
    state,
    provider,
    provider_reference: state === 'verified' ? reference : null,
    is_demo: isDemo,
    consent_id: consentId,
    result_meta: sanitiseMeta(outcome.meta),
    failure_code: failureCode,
    format_checked_at: nowIso,
    submitted_at: nowIso,
    verified_at: state === 'verified' || state === 'demo_verified' ? nowIso : null,
  });
  await deps.store.audit(userId, 'pan_verification', { state, provider, is_demo: isDemo });
  deps.log('pan_verify_done', { state, demo: isDemo });
  return { ok: true, ...base, state, isDemo };
}

// ---- Adapters --------------------------------------------------------------------------

/**
 * Demo/sandbox adapter. Accepts ONLY the synthetic fixtures in pan.ts; any other
 * value is refused locally and is never sent anywhere. Disabled in production.
 */
export const sandboxVerifier: PanVerifier = {
  name: 'demo-sandbox',
  verify(pan: string): Promise<VerifyOutcome> {
    const result = DEMO_PAN_FIXTURES[pan];
    if (!result) {
      return Promise.resolve({ state: 'failed', reference: null, meta: null, failureCode: 'sandbox_synthetic_values_only' });
    }
    return Promise.resolve({
      state: result,
      reference: null,
      meta: result === 'verified' ? { pan_active: true, name_match: true } : null,
      failureCode: result === 'failed' ? 'demo_failure' : null,
    });
  },
};

/**
 * Placeholder for the approved production provider (decision D-07 pending: no
 * provider, contract, credentials or retention terms exist yet). Intentionally
 * unimplemented: it refuses rather than pretending to verify.
 */
export function createProviderVerifier(): PanVerifier | null {
  return null; // returns an adapter only once a provider is approved and implemented
}
