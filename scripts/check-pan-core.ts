// Tests for the PAN verification core with in-memory fakes (no Deno, no network).
// Run: npm run test:pan
//
// The central assertion: the raw PAN reaches ONLY the verifier adapter. It must
// never appear in anything written to the store, the audit log, the safe logger
// or the response, for every outcome (verified, failed, pending, support,
// adapter error, unavailable).
import assert from 'node:assert/strict';

import { DEMO_PAN_FIXTURES, PAN_NOTICE_VERSION, isDemoPanFixture, isValidPanFormat, normalisePan } from '../supabase/functions/_shared/pan.ts';
import {
  effectiveMode,
  handleVerifyPan,
  sandboxVerifier,
  type PanVerifier,
  type VerificationWrite,
  type VerifyPanDeps,
  type VerifyPanRequest,
} from '../supabase/functions/_shared/verify-pan-core.ts';

let n = 0;
const t = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  n++;
  console.log('ok -', name);
};

const USER = '00000000-0000-4000-8000-0000000000a1';
const REAL_LOOKING_PAN = 'ABCPE1234F'; // valid shape; stands in for someone's real PAN
const seen = (...parts: unknown[]) => JSON.stringify(parts);

function harness(opts: {
  mode?: 'unavailable' | 'sandbox' | 'provider';
  verifier?: PanVerifier | null;
  env?: string;
  allowDemo?: boolean;
  state?: string | null;
  attempts?: number;
}) {
  const writes: VerificationWrite[] = [];
  const consents: unknown[][] = [];
  const audits: unknown[][] = [];
  const logs: unknown[][] = [];
  const verifierCalls: string[] = [];
  const verifier: PanVerifier | null =
    opts.verifier === undefined
      ? {
          name: 'demo-sandbox',
          verify: (pan) => {
            verifierCalls.push(pan);
            return sandboxVerifier.verify(pan);
          },
        }
      : opts.verifier;
  const deps: VerifyPanDeps = {
    configuredMode: opts.mode ?? 'sandbox',
    verifier,
    settings: { environment: opts.env ?? 'development', allowDemoVerification: opts.allowDemo ?? true },
    store: {
      recordConsent: async (...a) => (consents.push(a), 'consent-1'),
      getState: async () => (opts.state ?? 'not_started') as never,
      upsertVerification: async (_u, f) => void writes.push(f),
      countRecentAttempts: async () => opts.attempts ?? 0,
      audit: async (...a) => void audits.push(a),
    },
    now: () => new Date('2026-11-24T10:00:00Z'),
    log: (...a) => void logs.push(a),
  };
  return { deps, writes, consents, audits, logs, verifierCalls };
}

const verify = (pan: string, consent = PAN_NOTICE_VERSION): VerifyPanRequest => ({ action: 'verify', pan, consentVersion: consent });

// ---- format -------------------------------------------------------------------------------
await t('PAN format: valid shapes pass, wrong shapes fail', () => {
  for (const ok of ['ABCPE1234F', 'abcpe1234f', ' ABCPE 1234 F ', 'AAACB1234C', 'DEMPA0001D']) assert.ok(isValidPanFormat(ok), ok);
  for (const bad of ['', 'ABCDE1234F', 'ABCPE12345', 'ABCPE1234', '12345ABCDE', 'ABCPE1234FF', 'ABC-E1234F']) assert.ok(!isValidPanFormat(bad), bad);
  assert.equal(normalisePan(' abcpe 1234f '), 'ABCPE1234F');
});
await t('demo fixtures are valid-shaped but obviously synthetic', () => {
  for (const f of Object.keys(DEMO_PAN_FIXTURES)) {
    assert.ok(isValidPanFormat(f));
    assert.ok(isDemoPanFixture(f));
    assert.ok(f.startsWith('DEM'));
  }
  assert.ok(!isDemoPanFixture(REAL_LOOKING_PAN));
});

// ---- mode selection is server-controlled ---------------------------------------------------
await t('mode: sandbox is refused in production and without the demo flag; unconfigured is unavailable', () => {
  const ok = harness({}).deps;
  assert.equal(effectiveMode(ok), 'sandbox');
  assert.equal(effectiveMode(harness({ env: 'production' }).deps), 'unavailable');
  assert.equal(effectiveMode(harness({ allowDemo: false }).deps), 'unavailable');
  assert.equal(effectiveMode(harness({ mode: 'unavailable' }).deps), 'unavailable');
  assert.equal(effectiveMode(harness({ mode: 'provider', verifier: null }).deps), 'unavailable');
});

// ---- required-field / consent / format rejection: nothing is written ---------------------------
await t('invalid format: rejected, nothing stored, verifier never called', async () => {
  const h = harness({});
  const r = await handleVerifyPan(USER, verify('NOT-A-PAN'), h.deps);
  assert.deepEqual(r.ok, false);
  assert.equal(!r.ok && r.code, 'format_invalid');
  assert.equal(h.writes.length + h.consents.length + h.audits.length + h.verifierCalls.length, 0);
});
await t('missing or wrong consent version: rejected before any processing', async () => {
  for (const consent of ['', 'old-version']) {
    const h = harness({});
    const r = await handleVerifyPan(USER, verify('DEMPA0001D', consent), h.deps);
    assert.equal(!r.ok && r.code, 'consent_required');
    assert.equal(h.writes.length + h.verifierCalls.length, 0);
  }
});
await t('malformed request: rejected', async () => {
  const h = harness({});
  const r = await handleVerifyPan(USER, { action: 'verify', pan: 5 as never, consentVersion: PAN_NOTICE_VERSION }, h.deps);
  assert.equal(!r.ok && r.code, 'bad_request');
});
await t('rate limit: more than 5 attempts per hour refused', async () => {
  const h = harness({ attempts: 5 });
  const r = await handleVerifyPan(USER, verify('DEMPA0001D'), h.deps);
  assert.equal(!r.ok && r.code, 'rate_limited');
  assert.equal(h.verifierCalls.length, 0);
});

// ---- unavailable provider: truthful state, PAN never processed ---------------------------------
await t('unavailable: verify refuses and processes nothing; defer records "unavailable" without a PAN', async () => {
  const h = harness({ mode: 'unavailable', verifier: null });
  const r = await handleVerifyPan(USER, verify(REAL_LOOKING_PAN), h.deps);
  assert.equal(!r.ok && r.code, 'not_available');
  assert.equal(h.writes.length + h.consents.length, 0);
  const d = await handleVerifyPan(USER, { action: 'defer' }, h.deps);
  assert.ok(d.ok && d.state === 'unavailable');
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0]!.state, 'unavailable');
  assert.ok(!seen(h.writes, h.audits, h.logs, r, d).includes(REAL_LOOKING_PAN));
});
await t('defer never overwrites an existing result', async () => {
  const h = harness({ mode: 'unavailable', verifier: null, state: 'verified' });
  const d = await handleVerifyPan(USER, { action: 'defer' }, h.deps);
  assert.ok(d.ok && d.state === 'verified');
  assert.equal(h.writes.length, 0);
});
await t('status exposes only the mode and notice version', async () => {
  const r = await handleVerifyPan(USER, { action: 'status' }, harness({}).deps);
  assert.deepEqual(r, { ok: true, mode: 'sandbox', noticeVersion: PAN_NOTICE_VERSION });
});

// ---- sandbox outcomes -----------------------------------------------------------------------------
for (const [pan, expected] of [
  ['DEMPA0001D', 'demo_verified'],
  ['DEMPB0002F', 'failed'],
  ['DEMPC0003G', 'pending'],
  ['DEMPD0004H', 'needs_support'],
] as const) {
  await t(`sandbox ${pan}: stored as "${expected}", flagged demo, never "verified"`, async () => {
    const h = harness({});
    const r = await handleVerifyPan(USER, verify(pan), h.deps);
    assert.ok(r.ok && r.state === expected && r.isDemo === true);
    const last = h.writes[h.writes.length - 1]!;
    assert.equal(last.state, expected);
    assert.equal(last.is_demo, true);
    assert.notEqual(last.state, 'verified');
    assert.equal(last.provider, 'demo-sandbox');
    assert.equal(last.provider_reference, null);
    assert.equal(h.writes[0]!.state, 'format_checked'); // the format check is recorded first, as its own state
    assert.equal(h.consents.length, 1);
    assert.deepEqual(h.consents[0], [USER, PAN_NOTICE_VERSION, 'demo-sandbox']);
  });
}
await t('sandbox refuses real-looking values locally (no external send) and stores "failed"', async () => {
  const h = harness({});
  const r = await handleVerifyPan(USER, verify(REAL_LOOKING_PAN), h.deps);
  assert.ok(r.ok && r.state === 'failed');
  assert.equal(h.writes[h.writes.length - 1]!.failure_code, 'sandbox_synthetic_values_only');
});
await t('an already verified account is never downgraded or re-verified', async () => {
  const h = harness({ state: 'verified' });
  const r = await handleVerifyPan(USER, verify('DEMPB0002F'), h.deps);
  assert.ok(r.ok && r.state === 'verified');
  assert.equal(h.writes.length + h.verifierCalls.length, 0);
});

// ---- provider mode (adapter mocked) ----------------------------------------------------------------
const provider = (outcome: Awaited<ReturnType<PanVerifier['verify']>> | Error): PanVerifier => ({
  name: 'mock-provider',
  verify: async () => {
    if (outcome instanceof Error) throw outcome;
    return outcome;
  },
});
await t('provider success with a reference -> "verified" (real, not demo)', async () => {
  const h = harness({ mode: 'provider', verifier: provider({ state: 'verified', reference: 'txn-123', meta: { pan_active: true, name_match: true, extra: 'x' }, failureCode: null }) });
  const r = await handleVerifyPan(USER, verify(REAL_LOOKING_PAN), h.deps);
  assert.ok(r.ok && r.state === 'verified' && r.isDemo === false);
  const last = h.writes[h.writes.length - 1]!;
  assert.equal(last.provider_reference, 'txn-123');
  assert.equal(last.is_demo, false);
  assert.deepEqual(last.result_meta, { pan_active: true, name_match: true }); // allow-list only
  assert.ok(last.verified_at);
});
await t('provider "verified" WITHOUT a reference is downgraded to needs_support', async () => {
  const h = harness({ mode: 'provider', verifier: provider({ state: 'verified', reference: null, meta: null, failureCode: null }) });
  const r = await handleVerifyPan(USER, verify(REAL_LOOKING_PAN), h.deps);
  assert.ok(r.ok && r.state === 'needs_support');
});
await t('provider pending / failure are stored as such', async () => {
  for (const state of ['pending', 'failed'] as const) {
    const h = harness({ mode: 'provider', verifier: provider({ state, reference: null, meta: null, failureCode: state === 'failed' ? 'mismatch' : null }) });
    const r = await handleVerifyPan(USER, verify(REAL_LOOKING_PAN), h.deps);
    assert.ok(r.ok && r.state === state);
    assert.equal(h.writes[h.writes.length - 1]!.verified_at, null);
  }
});
await t('provider throwing an error that echoes the PAN: stored as needs_support, error never logged or stored', async () => {
  const h = harness({ mode: 'provider', verifier: provider(new Error(`upstream failed for ${REAL_LOOKING_PAN}`)) });
  const r = await handleVerifyPan(USER, verify(REAL_LOOKING_PAN), h.deps);
  assert.ok(r.ok && r.state === 'needs_support');
  assert.equal(h.writes[h.writes.length - 1]!.failure_code, 'provider_error');
  assert.ok(!seen(h.writes, h.audits, h.logs, r).includes(REAL_LOOKING_PAN));
});

// ---- the central privacy assertion ---------------------------------------------------------------------
await t('the raw PAN never appears in stored data, audit, logs or responses (every outcome)', async () => {
  const outcomes: PanVerifier[] = [
    provider({ state: 'verified', reference: 'ref-1', meta: { name_match: true }, failureCode: null }),
    provider({ state: 'failed', reference: null, meta: null, failureCode: 'x' }),
    provider({ state: 'pending', reference: null, meta: null, failureCode: null }),
    provider({ state: 'needs_support', reference: null, meta: null, failureCode: null }),
    provider(new Error('boom')),
  ];
  for (const v of outcomes) {
    const h = harness({ mode: 'provider', verifier: v });
    const r = await handleVerifyPan(USER, verify(` ${REAL_LOOKING_PAN.toLowerCase()} `), h.deps);
    const everything = seen(h.writes, h.consents, h.audits, h.logs, r);
    assert.ok(!everything.toUpperCase().includes(REAL_LOOKING_PAN), 'PAN leaked');
    assert.ok(!everything.toUpperCase().includes('ABCPE'), 'PAN fragment leaked');
  }
  const sb = harness({});
  const r = await handleVerifyPan(USER, verify('DEMPA0001D'), sb.deps);
  assert.ok(!seen(sb.writes, sb.consents, sb.audits, sb.logs, r).includes('DEMPA0001D'));
  assert.deepEqual(sb.verifierCalls, ['DEMPA0001D']); // only the adapter saw it
});

console.log(`\n${n} checks passed`);
