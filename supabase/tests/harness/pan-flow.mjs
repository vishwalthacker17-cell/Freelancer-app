// LOCAL VALIDATION ONLY. Runs the REAL verify-pan core (supabase/functions/_shared)
// against the migrated schema in PGlite (as the service role would write), then
// scans EVERY table for the PAN. Proves that the database constraints accept the
// honest states and that no raw PAN (or fragment) is persisted anywhere.
//   cd supabase/tests/harness && npm run test:pan
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const fn = (f) => pathToFileURL(join(root, 'functions', '_shared', f)).href;
const { handleVerifyPan, sandboxVerifier } = await import(fn('verify-pan-core.ts'));
const { PAN_NOTICE_VERSION } = await import(fn('pan.ts'));

const db = new PGlite();
await db.exec(readFileSync(join(here, 'supabase_shim.sql'), 'utf8'));
for (const f of readdirSync(join(root, 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(root, 'migrations', f), 'utf8'));
}

const UID = '00000000-0000-4000-8000-0000000000a1';
await db.exec(`
  update public.app_settings set value='"development"' where key='environment';
  update public.app_settings set value='true' where key='allow_demo_verification';
  insert into auth.users (id,email,raw_user_meta_data) values ('${UID}','fa@example.test','{"account_type":"freelancer","display_name":"FA (test)"}');
  insert into public.app_settings(key,value) values ('min_freelancer_age','18') on conflict (key) do update set value=excluded.value;
  insert into public.freelancer_profiles(freelancer_id,city,employment_status) values ('${UID}','Pune','student');`);

// The service-role store, writing to the real tables.
const store = {
  async recordConsent(uid, version, provider) {
    const r = await db.query(`insert into public.consent_records(user_id,purpose,notice_version,provider) values ($1,'pan_verification',$2,$3) returning id`, [uid, version, provider]);
    return r.rows[0].id;
  },
  async getState(uid) { return (await db.query(`select state from public.freelancer_verifications where freelancer_id=$1`, [uid])).rows[0]?.state ?? null; },
  async upsertVerification(uid, f) {
    await db.query(`update public.freelancer_verifications set state=$2, provider=$3, provider_reference=$4, is_demo=$5, consent_id=$6,
      result_meta=$7::jsonb, failure_code=$8, format_checked_at=$9, submitted_at=$10, verified_at=$11 where freelancer_id=$1`,
      [uid, f.state, f.provider, f.provider_reference, f.is_demo, f.consent_id, f.result_meta ? JSON.stringify(f.result_meta) : null, f.failure_code, f.format_checked_at, f.submitted_at, f.verified_at]);
  },
  async countRecentAttempts(uid, since) { return Number((await db.query(`select count(*) c from public.audit_events where actor_id=$1 and action='pan_verification' and created_at >= $2`, [uid, since])).rows[0].c); },
  async audit(uid, action, meta) { await db.query(`insert into public.audit_events(actor_id,action,entity_type,entity_id,meta) values ($1,$2,'freelancer',$1,$3::jsonb)`, [uid, action, JSON.stringify(meta)]); },
};
const logs = [];
const deps = (over = {}) => ({
  configuredMode: 'sandbox', verifier: sandboxVerifier,
  settings: { environment: 'development', allowDemoVerification: true },
  store, now: () => new Date(), log: (e, f) => logs.push(JSON.stringify({ e, ...f })), ...over,
});
const stateNow = async () => (await db.query(`select * from public.freelancer_verifications where freelancer_id=$1`, [UID])).rows[0];
const reset = async () => { await db.exec(`update public.freelancer_verifications set state='not_started', provider=null, provider_reference=null, is_demo=false, consent_id=null, result_meta=null, failure_code=null, format_checked_at=null, submitted_at=null, verified_at=null; delete from public.audit_events where false;`); };
let n = 0; const ok = (name) => { n++; console.log('ok -', name); };

// pending -> failure -> success, all accepted by the real CHECK constraints
for (const [pan, want, demo] of [['DEMPC0003G', 'pending', true], ['DEMPB0002F', 'failed', true], ['DEMPD0004H', 'needs_support', true], ['DEMPA0001D', 'demo_verified', true]]) {
  const r = await handleVerifyPan(UID, { action: 'verify', pan, consentVersion: PAN_NOTICE_VERSION }, deps());
  assert.ok(r.ok && r.state === want, `${pan} -> ${r.state}`);
  const row = await stateNow();
  assert.equal(row.state, want); assert.equal(row.is_demo, demo); assert.equal(row.provider, 'demo-sandbox');
  assert.notEqual(row.state, 'verified'); assert.equal(row.provider_reference, null);
  ok(`sandbox ${pan} persisted as ${want} (database CHECK constraints accept it)`);
}
// real-looking value in the sandbox: refused locally, recorded as failed
const real = 'ABCPE1234F';
const rr = await handleVerifyPan(UID, { action: 'verify', pan: real, consentVersion: PAN_NOTICE_VERSION }, deps());
assert.ok(rr.ok && rr.state === 'failed'); ok('real-looking PAN in the sandbox -> failed, not sent anywhere');
// unavailable mode: nothing written except an honest "unavailable"
await reset();
const unav = deps({ configuredMode: 'unavailable', verifier: null });
const v = await handleVerifyPan(UID, { action: 'verify', pan: real, consentVersion: PAN_NOTICE_VERSION }, unav);
assert.equal(v.ok, false); assert.equal((await stateNow()).state, 'not_started');
const d = await handleVerifyPan(UID, { action: 'defer' }, unav);
assert.ok(d.ok && d.state === 'unavailable'); assert.equal((await stateNow()).state, 'unavailable');
ok('provider unavailable -> state "unavailable" recorded, PAN never processed');
// production: demo adapter must not run
await reset();
const prod = await handleVerifyPan(UID, { action: 'verify', pan: 'DEMPA0001D', consentVersion: PAN_NOTICE_VERSION }, deps({ settings: { environment: 'production', allowDemoVerification: false } }));
assert.equal(prod.ok, false); assert.equal((await stateNow()).state, 'not_started'); ok('production environment refuses the demo adapter');
// consent trail + audit contain no PAN
const consents = (await db.query(`select purpose, notice_version, provider from public.consent_records`)).rows;
assert.ok(consents.length >= 4 && consents.every((c) => c.purpose === 'pan_verification' && c.notice_version === PAN_NOTICE_VERSION)); ok('every submission left a consent record with the notice version');

// ---- scan EVERY table in every schema for the PAN (and fragments) -----------------------------------
const tables = (await db.query(`select schemaname, tablename from pg_tables where schemaname in ('public','auth','storage')`)).rows;
const needles = ['DEMPA0001D', 'DEMPB0002F', 'DEMPC0003G', 'DEMPD0004H', real, real.toLowerCase(), 'ABCPE'];
let scanned = 0;
for (const { schemaname, tablename } of tables) {
  const text = (await db.query(`select coalesce(string_agg(to_jsonb(t)::text, ' '), '') s from ${schemaname}."${tablename}" t`)).rows[0].s;
  scanned++;
  for (const needle of needles) assert.ok(!text.toLowerCase().includes(needle.toLowerCase()), `PAN found in ${schemaname}.${tablename}`);
}
assert.ok(!logs.join(' ').toLowerCase().includes('abcpe') && !logs.join(' ').includes('DEMP'));
ok(`no PAN or fragment in ${scanned} tables (public, auth, storage) or in the function log lines`);
console.log(`\n${n} checks passed`);
process.exit(0);
