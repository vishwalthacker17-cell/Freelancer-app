// LOCAL VALIDATION ONLY. Runs the REAL verify-gst core (supabase/functions/_shared)
// against the migrated schema in PGlite (as the service role would write), then
// checks the publish gate (company_can_publish) and scans every table for the GSTIN.
//   cd supabase/tests/harness && npm run test:gst
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const fn = (f) => pathToFileURL(join(root, 'functions', '_shared', f)).href;
const { handleVerifyGst, sandboxGstVerifier } = await import(fn('verify-gst-core.ts'));
const { GST_NOTICE_VERSION } = await import(fn('gstin.ts'));

const db = new PGlite();
await db.exec(readFileSync(join(here, 'supabase_shim.sql'), 'utf8'));
for (const f of readdirSync(join(root, 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(root, 'migrations', f), 'utf8'));
}

const UID = '00000000-0000-4000-8000-0000000000c1';
const A = '99DEMOA0001D1Z4', B = '99DEMOB0002D1Z2', C = '99DEMOC0003D1Z0', D = '99DEMOD0004D1ZY', E = '99DEMOE0005D1ZW';
const NAME = 'Demo Trading Co Pvt Ltd';
await db.exec(`
  update public.app_settings set value='"development"' where key='environment';
  update public.app_settings set value='true' where key='allow_demo_verification';
  insert into auth.users (id,email,raw_user_meta_data) values ('${UID}','co@example.test','{"account_type":"company","display_name":"Co (test)"}');`);
const company = (await db.query(`insert into public.companies(owner_id,name,description,business_city) values ($1,$2,'We make demo things.','Pune') returning id`, [UID, NAME])).rows[0].id;
const setGstin = (g) => db.query(`insert into public.company_private(company_id,gstin,phone,contact_email,address_line) values ($1,$2,'+919876543210','hr@example.test','Plot 4, Demo Park') on conflict (company_id) do update set gstin=excluded.gstin`, [company, g]);
await setGstin(A);

const store = {
  async getCompany(uid) {
    const c = (await db.query(`select c.id, c.name, p.gstin, coalesce(v.state,'not_started') state from public.companies c left join public.company_private p on p.company_id=c.id left join public.company_verifications v on v.company_id=c.id where c.owner_id=$1`, [uid])).rows[0];
    return c ? { companyId: c.id, name: c.name, gstin: c.gstin, state: c.state } : null;
  },
  async recordConsent(uid, version, provider) {
    return (await db.query(`insert into public.consent_records(user_id,purpose,notice_version,provider) values ($1,'gst_verification',$2,$3) returning id`, [uid, version, provider])).rows[0].id;
  },
  async upsertVerification(cid, f) {
    await db.query(`insert into public.company_verifications(company_id,kind,state,provider,provider_reference,is_demo,consent_id,result_meta,failure_code,format_checked_at,submitted_at,verified_at)
      values ($1,'gst',$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)
      on conflict (company_id) do update set state=excluded.state, provider=excluded.provider, provider_reference=excluded.provider_reference, is_demo=excluded.is_demo,
        consent_id=excluded.consent_id, result_meta=excluded.result_meta, failure_code=excluded.failure_code, format_checked_at=excluded.format_checked_at,
        submitted_at=excluded.submitted_at, verified_at=excluded.verified_at`,
      [cid, f.state, f.provider, f.provider_reference, f.is_demo, f.consent_id, f.result_meta ? JSON.stringify(f.result_meta) : null, f.failure_code, f.format_checked_at, f.submitted_at, f.verified_at]);
  },
  async countRecentAttempts() { return 0; }, // rate limiting is covered by the core tests
  async audit(uid, action, meta) { await db.query(`insert into public.audit_events(actor_id,action,entity_type,entity_id,meta) values ($1,$2,'company',$1,$3::jsonb)`, [uid, action, JSON.stringify(meta)]); },
};
const logs = [];
const deps = (over = {}) => ({
  configuredMode: 'sandbox', verifier: sandboxGstVerifier,
  settings: { environment: 'development', allowDemoVerification: true },
  store, now: () => new Date(), log: (e, f) => logs.push(JSON.stringify({ e, ...f })), ...over,
});
const row = async () => (await db.query(`select * from public.company_verifications where company_id=$1`, [company])).rows[0];
const canPublish = async () => (await db.query(`select public.company_can_publish($1) as ok`, [company])).rows[0].ok;
const verify = (over) => handleVerifyGst(UID, { action: 'verify', consentVersion: GST_NOTICE_VERSION }, deps(over));
let n = 0; const ok = (name) => { n++; console.log('ok -', name); };

// every outcome is accepted by the real CHECK constraints and never "verified"
for (const [g, want] of [[C, 'pending'], [B, 'failed'], [D, 'needs_support'], [E, 'failed'], [A, 'demo_verified']]) {
  await setGstin(g);
  const r = await verify();
  assert.ok(r.ok && r.state === want, `${g} -> ${r.state}`);
  const v = await row();
  assert.equal(v.state, want); assert.equal(v.is_demo, true); assert.equal(v.provider, 'demo-sandbox');
  assert.equal(v.provider_reference, null); assert.notEqual(v.state, 'verified');
  ok(`sandbox ${g} persisted as ${want} (database CHECK constraints accept it)`);
  // changing GSTIN resets the verification (trigger), so the next iteration starts clean
}

// publish gate
assert.equal((await row()).state, 'demo_verified');
assert.equal(await canPublish(), true); ok('demo_verified may publish in a non-production environment');
// the settings guard refuses production while demo verification is enabled: turn it off first
await db.exec(`update public.app_settings set value='false' where key='allow_demo_verification'`);
await db.exec(`update public.app_settings set value='"production"' where key='environment'`);
assert.equal(await canPublish(), false); ok('the same demo_verified company can NOT publish in production');
const prod = await verify({ settings: { environment: 'production', allowDemoVerification: false } });
assert.equal(prod.ok, false); ok('production environment refuses the demo adapter (nothing written)');

// invalidation: changing name or GSTIN after a result resets the state
await db.exec(`update public.app_settings set value='"development"' where key='environment'`);
await db.exec(`update public.app_settings set value='true' where key='allow_demo_verification'`);
await setGstin(A); await verify();
assert.equal((await row()).state, 'demo_verified');
await db.query(`update public.companies set name='Renamed Traders' where id=$1`, [company]);
assert.equal((await row()).state, 'not_started'); assert.equal(await canPublish(), false); ok('renaming the company resets verification and removes publish permission');
await db.query(`update public.companies set name=$2 where id=$1`, [company, NAME]);
await verify(); assert.equal((await row()).state, 'demo_verified');
await setGstin(B);
assert.equal((await row()).state, 'not_started'); ok('changing the GSTIN resets verification');

// unavailable: nothing processed, honest state
await setGstin(A);
const unav = { configuredMode: 'unavailable', verifier: null };
assert.equal((await verify(unav)).ok, false); assert.equal((await row()).state, 'not_started');
const d = await handleVerifyGst(UID, { action: 'defer' }, deps(unav));
assert.ok(d.ok && d.state === 'unavailable'); assert.equal((await row()).state, 'unavailable'); assert.equal(await canPublish(), false);
ok('provider unavailable -> "unavailable" recorded, GSTIN not processed, publishing stays off');

// consent trail
const consents = (await db.query(`select purpose, notice_version from public.consent_records`)).rows;
assert.ok(consents.length >= 6 && consents.every((c) => c.purpose === 'gst_verification' && c.notice_version === GST_NOTICE_VERSION));
ok('every submission left a consent record with the notice version');

// ---- scan every table EXCEPT the owner-only company_private for the GSTINs --------------------------------
const tables = (await db.query(`select schemaname, tablename from pg_tables where schemaname in ('public','auth','storage')`)).rows;
let scanned = 0;
for (const { schemaname, tablename } of tables) {
  if (tablename === 'company_private') continue; // the one approved private home of the GSTIN
  const text = (await db.query(`select coalesce(string_agg(to_jsonb(t)::text, ' '), '') s from ${schemaname}."${tablename}" t`)).rows[0].s.toLowerCase();
  scanned++;
  for (const g of [A, B, C, D, E]) assert.ok(!text.includes(g.toLowerCase()), `GSTIN found in ${schemaname}.${tablename}`);
}
const blob = logs.join(' ').toLowerCase();
for (const g of [A, B, C, D, E]) assert.ok(!blob.includes(g.toLowerCase()));
ok(`no GSTIN in ${scanned} tables (public, auth, storage; company_private excluded) or in the function log lines`);
console.log(`\n${n} checks passed`);
process.exit(0);
