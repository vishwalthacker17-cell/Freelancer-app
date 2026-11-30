// Tests for GSTIN format checks and the GST verification core (in-memory fakes,
// no Deno, no network). Run: npm run test:gst
//
// Central assertions: the GSTIN reaches ONLY the verifier adapter; the provider's
// returned name never reaches the store/audit/logs/response (only booleans do);
// demo results are never `verified`; downtime/errors never produce success.
import assert from 'node:assert/strict';

import {
  DEMO_GSTIN_FIXTURES,
  GST_NOTICE_VERSION,
  companyNamesMatch,
  gstinCheckChar,
  isDemoGstinFixture,
  isValidGstinFormat,
  normaliseGstin,
} from '../supabase/functions/_shared/gstin.ts';
import {
  effectiveGstMode,
  handleVerifyGst,
  sandboxGstVerifier,
  type GstOutcome,
  type GstVerificationWrite,
  type GstVerifier,
  type VerifyGstDeps,
} from '../supabase/functions/_shared/verify-gst-core.ts';

let n = 0;
const t = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  n++;
  console.log('ok -', name);
};

const USER = '00000000-0000-4000-8000-0000000000b1';
const A = '99DEMOA0001D1Z4'; // found + active, legal name "Demo Trading Co"
const B = '99DEMOB0002D1Z2'; // not found
const C = '99DEMOC0003D1Z0'; // pending
const D = '99DEMOD0004D1ZY'; // needs support
const E = '99DEMOE0005D1ZW'; // inactive
const SAMPLE = '27AAPFU0939F1ZV'; // widely published sample with a valid check character
const seen = (...parts: unknown[]) => JSON.stringify(parts);

function harness(opts: {
  mode?: 'unavailable' | 'sandbox' | 'provider';
  verifier?: GstVerifier | null;
  env?: string;
  allowDemo?: boolean;
  state?: string;
  gstin?: string | null;
  name?: string;
  attempts?: number;
}) {
  const writes: GstVerificationWrite[] = [];
  const consents: unknown[][] = [];
  const audits: unknown[][] = [];
  const logs: unknown[][] = [];
  const calls: string[] = [];
  const verifier: GstVerifier | null =
    opts.verifier === undefined
      ? { name: 'demo-sandbox', verify: (g) => (calls.push(g), sandboxGstVerifier.verify(g)) }
      : opts.verifier;
  const deps: VerifyGstDeps = {
    configuredMode: opts.mode ?? 'sandbox',
    verifier,
    settings: { environment: opts.env ?? 'development', allowDemoVerification: opts.allowDemo ?? true },
    store: {
      getCompany: async () => ({
        companyId: 'co-1',
        name: opts.name ?? 'Demo Trading Co Pvt Ltd',
        gstin: opts.gstin === undefined ? A : opts.gstin,
        state: (opts.state ?? 'not_started') as never,
      }),
      recordConsent: async (...a) => (consents.push(a), 'consent-1'),
      upsertVerification: async (_c, f) => void writes.push(f),
      countRecentAttempts: async () => opts.attempts ?? 0,
      audit: async (...a) => void audits.push(a),
    },
    now: () => new Date('2026-11-24T10:00:00Z'),
    log: (...a) => void logs.push(a),
  };
  return { deps, writes, consents, audits, logs, calls };
}
const verify = { action: 'verify', consentVersion: GST_NOTICE_VERSION } as const;
const last = (w: GstVerificationWrite[]) => w[w.length - 1]!;

// ---- format ------------------------------------------------------------------------------------
await t('valid GSTIN format (published sample, check character correct)', () => {
  assert.equal(isValidGstinFormat(SAMPLE), true);
  assert.equal(isValidGstinFormat(' 27aapfu0939f1zv '), true); // normalised
  assert.equal(normaliseGstin(' 27aa pfu0939f1zv'), SAMPLE);
});
await t('all demo fixtures pass the format check and are recognised', () => {
  for (const g of Object.keys(DEMO_GSTIN_FIXTURES)) {
    assert.equal(isValidGstinFormat(g), true, g);
    assert.equal(isDemoGstinFixture(g), true);
  }
  assert.equal(isDemoGstinFixture(SAMPLE), false);
});
await t('invalid formats rejected', () => {
  const bad = [
    '', '27AAPFU0939F1Z', '27AAPFU0939F1ZVV', '27AAPFU0939F1ZX', // wrong length / wrong check character
    '00AAPFU0939F1ZV', '39AAPFU0939F1ZV', // state code out of range
    '27AAPFU0939F1YV', // 14th char must be Z
    '27AAPFU09391F1ZV', 'AAAAAAAAAAAAAAA', '27aapfu0939f1z!', '27AAPFU0939F0ZV', // entity char cannot be 0
  ];
  for (const b of bad) assert.equal(isValidGstinFormat(b), false, b);
});
await t('check character algorithm matches the sample', () => {
  assert.equal(gstinCheckChar(SAMPLE.slice(0, 14)), 'V');
});
await t('company name comparison ignores case, punctuation and legal-form words', () => {
  assert.equal(companyNamesMatch('Demo Trading Co', 'DEMO TRADING CO. PRIVATE LIMITED'), true);
  assert.equal(companyNamesMatch('Acme & Sons Pvt. Ltd.', 'ACME AND SONS'), true);
  assert.equal(companyNamesMatch('Demo Trading Co', 'Other Traders'), false);
  assert.equal(companyNamesMatch('Pvt Ltd', 'Pvt Ltd'), false); // nothing left to compare
});

// ---- modes -------------------------------------------------------------------------------------
await t('effective mode: no verifier or production never allows sandbox', () => {
  const s = (env: string, allow: boolean) => ({ environment: env, allowDemoVerification: allow });
  assert.equal(effectiveGstMode({ configuredMode: 'unavailable', verifier: null, settings: s('development', true) }), 'unavailable');
  assert.equal(effectiveGstMode({ configuredMode: 'provider', verifier: null, settings: s('production', false) }), 'unavailable');
  assert.equal(effectiveGstMode({ configuredMode: 'sandbox', verifier: sandboxGstVerifier, settings: s('production', true) }), 'unavailable');
  assert.equal(effectiveGstMode({ configuredMode: 'sandbox', verifier: sandboxGstVerifier, settings: s('development', false) }), 'unavailable');
  assert.equal(effectiveGstMode({ configuredMode: 'sandbox', verifier: sandboxGstVerifier, settings: s('development', true) }), 'sandbox');
});

// ---- outcomes ----------------------------------------------------------------------------------
await t('sandbox success is demo_verified, flagged demo, never verified', async () => {
  const h = harness({});
  const r = await handleVerifyGst(USER, verify, h.deps);
  assert.deepEqual([r.ok, (r as { state?: string }).state, (r as { isDemo?: boolean }).isDemo], [true, 'demo_verified', true]);
  const w = last(h.writes);
  assert.equal(w.state, 'demo_verified');
  assert.equal(w.is_demo, true);
  assert.equal(w.provider_reference, null);
  assert.deepEqual(w.result_meta, { status_active: true, legal_name_match: true });
  assert.ok(h.writes.every((x) => x.state !== 'verified'));
  assert.equal(h.writes[0]!.state, 'format_checked'); // intermediate state recorded first
});
await t('pending provider result stays pending (not success)', async () => {
  const h = harness({ gstin: C });
  const r = (await handleVerifyGst(USER, verify, h.deps)) as { state?: string };
  assert.equal(r.state, 'pending');
  assert.equal(last(h.writes).verified_at, null);
});
await t('not found fails', async () => {
  const h = harness({ gstin: B });
  const r = (await handleVerifyGst(USER, verify, h.deps)) as { state?: string };
  assert.equal(r.state, 'failed');
  assert.equal(last(h.writes).failure_code, 'gstin_not_found');
});
await t('inactive registration fails', async () => {
  const h = harness({ gstin: E });
  assert.equal(((await handleVerifyGst(USER, verify, h.deps)) as { state?: string }).state, 'failed');
  assert.equal(last(h.writes).failure_code, 'gstin_inactive');
});
await t('provider needs-support result is needs_support', async () => {
  const h = harness({ gstin: D });
  assert.equal(((await handleVerifyGst(USER, verify, h.deps)) as { state?: string }).state, 'needs_support');
});
await t('name mismatch fails with a boolean only', async () => {
  const h = harness({ name: 'Totally Different Traders' });
  const r = (await handleVerifyGst(USER, verify, h.deps)) as { state?: string };
  assert.equal(r.state, 'failed');
  assert.equal(last(h.writes).failure_code, 'name_mismatch');
  assert.equal(last(h.writes).result_meta?.legal_name_match, false);
});
await t('non-synthetic GSTIN in sandbox is refused locally (no real value simulated)', async () => {
  const h = harness({ gstin: SAMPLE });
  assert.equal(((await handleVerifyGst(USER, verify, h.deps)) as { state?: string }).state, 'failed');
  assert.equal(last(h.writes).failure_code, 'sandbox_synthetic_values_only');
});
await t('provider downtime (adapter throws) never marks success', async () => {
  const h = harness({ mode: 'provider', verifier: { name: 'acme-gst', verify: async () => { throw new Error('boom ' + A); } } });
  const r = (await handleVerifyGst(USER, verify, h.deps)) as { state?: string };
  assert.equal(r.state, 'needs_support');
  assert.equal(last(h.writes).failure_code, 'provider_error');
  assert.ok(!seen(h.logs, h.audits, h.writes).includes(A));
});

// ---- real provider semantics (fake approved adapter) -------------------------------------------
const realOutcome = (o: Partial<GstOutcome>): GstVerifier => ({
  name: 'acme-gst',
  verify: async () => ({ result: 'found', reference: 'ref-123', legalName: 'DEMO TRADING CO PRIVATE LIMITED', active: true, failureCode: null, ...o }),
});
await t('real provider success with reference and matching name is verified (not demo)', async () => {
  const h = harness({ mode: 'provider', verifier: realOutcome({}), env: 'production', allowDemo: false });
  const r = (await handleVerifyGst(USER, verify, h.deps)) as { state?: string; isDemo?: boolean };
  assert.deepEqual([r.state, r.isDemo], ['verified', false]);
  const w = last(h.writes);
  assert.deepEqual([w.is_demo, w.provider_reference, w.provider], [false, 'ref-123', 'acme-gst']);
  assert.ok(w.verified_at);
});
await t('real provider success WITHOUT a reference is not verified', async () => {
  const h = harness({ mode: 'provider', verifier: realOutcome({ reference: null }) });
  assert.equal(((await handleVerifyGst(USER, verify, h.deps)) as { state?: string }).state, 'needs_support');
});
await t('identity not returned cannot auto-verify', async () => {
  const h = harness({ mode: 'provider', verifier: realOutcome({ legalName: null }) });
  assert.equal(((await handleVerifyGst(USER, verify, h.deps)) as { state?: string }).state, 'needs_support');
});
await t('already verified is not downgraded or re-sent', async () => {
  const h = harness({ mode: 'provider', verifier: realOutcome({}), state: 'verified' });
  const r = (await handleVerifyGst(USER, verify, h.deps)) as { state?: string };
  assert.equal(r.state, 'verified');
  assert.equal(h.writes.length, 0);
});

// ---- unavailable / guards ----------------------------------------------------------------------
await t('unavailable: verify refused, nothing sent, nothing stored; defer records unavailable', async () => {
  const h = harness({ mode: 'unavailable', verifier: null });
  const r = await handleVerifyGst(USER, verify, h.deps);
  assert.deepEqual(r, { ok: false, code: 'not_available', mode: 'unavailable' });
  assert.equal(h.writes.length + h.consents.length, 0);
  const d = (await handleVerifyGst(USER, { action: 'defer' }, h.deps)) as { state?: string };
  assert.equal(d.state, 'unavailable');
  assert.equal(last(h.writes).state, 'unavailable');
});
await t('production with sandbox configured is unavailable', async () => {
  const h = harness({ env: 'production' });
  assert.equal((await handleVerifyGst(USER, verify, h.deps)).ok, false);
  assert.equal(h.calls.length, 0);
});
await t('consent version required; invalid stored GSTIN and missing GSTIN rejected', async () => {
  let h = harness({});
  assert.deepEqual(await handleVerifyGst(USER, { action: 'verify', consentVersion: 'old' }, h.deps), { ok: false, code: 'consent_required', mode: 'sandbox' });
  h = harness({ gstin: '27AAPFU0939F1ZX' });
  assert.equal((await handleVerifyGst(USER, verify, h.deps) as { code?: string }).code, 'format_invalid');
  h = harness({ gstin: null });
  assert.equal((await handleVerifyGst(USER, verify, h.deps) as { code?: string }).code, 'gstin_missing');
  assert.equal(h.calls.length, 0);
});
await t('rate limited after 5 attempts per hour', async () => {
  const h = harness({ attempts: 5 });
  assert.equal((await handleVerifyGst(USER, verify, h.deps) as { code?: string }).code, 'rate_limited');
  assert.equal(h.calls.length, 0);
});

// ---- leakage -----------------------------------------------------------------------------------
await t('GSTIN and provider legal name never reach store, consent, audit, logs or response', async () => {
  for (const g of Object.keys(DEMO_GSTIN_FIXTURES)) {
    const h = harness({ gstin: g });
    const r = await handleVerifyGst(USER, verify, h.deps);
    const blob = seen(r, h.writes, h.consents, h.audits, h.logs);
    assert.ok(!blob.includes(g), `gstin ${g} leaked`);
    assert.ok(!/demo trading/i.test(blob), 'legal name leaked');
    assert.deepEqual(h.calls, [g]); // the adapter, and only the adapter, received it
  }
});

console.log(`\n${n} checks passed`);
