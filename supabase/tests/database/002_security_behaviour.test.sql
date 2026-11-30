-- pgTAP: behavioural security tests (RLS, grants, RPCs, triggers, Storage).
-- Self-contained: builds fictional fixtures inside a transaction and rolls back.
-- Identities: FA/FB/FC freelancers, CA/CB/CU/CN companies, ADM admin.
-- Run with `supabase test db` against a LOCAL stack (or the PGlite harness).
begin;
select no_plan();

-- ---------------------------------------------------------------------------
-- Test helpers (transaction-scoped; removed by the rollback)
-- ---------------------------------------------------------------------------
create schema tests;
grant usage on schema tests to public;
create function tests.u(p text) returns uuid language sql immutable as $$
  select case p
    when 'fa' then '00000000-0000-4000-8000-0000000000a1'::uuid
    when 'fb' then '00000000-0000-4000-8000-0000000000a2'::uuid
    when 'fc' then '00000000-0000-4000-8000-0000000000a3'::uuid
    when 'fd' then '00000000-0000-4000-8000-0000000000a4'::uuid
    when 'ca' then '00000000-0000-4000-8000-0000000000c1'::uuid
    when 'cb' then '00000000-0000-4000-8000-0000000000c2'::uuid
    when 'cu' then '00000000-0000-4000-8000-0000000000c3'::uuid
    when 'cn' then '00000000-0000-4000-8000-0000000000c4'::uuid
    when 'adm' then '00000000-0000-4000-8000-0000000000ad'::uuid
    when 'ghost' then '00000000-0000-4000-8000-0000000000ee'::uuid
  end
$$;
create function tests.act_as(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', tests.u(p)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', tests.u(p), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function tests.act_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;
grant execute on all functions in schema tests to public;

-- ---------------------------------------------------------------------------
-- Fixtures (as the migration owner). All data is fictional; GSTINs/phones are
-- obviously fake patterns, never real identifiers.
-- ---------------------------------------------------------------------------
update public.app_settings set value = '"development"' where key = 'environment';
update public.app_settings set value = 'true' where key = 'allow_demo_verification';
insert into public.app_settings (key, value) values ('min_freelancer_age', '18')
on conflict (key) do update set value = excluded.value;

insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('fa'),  'fa@example.test',  '{"account_type":"freelancer","display_name":"Freelancer A (test)"}'),
  (tests.u('fb'),  'fb@example.test',  '{"account_type":"freelancer","display_name":"Freelancer B (test)"}'),
  (tests.u('fc'),  'fc@example.test',  '{"account_type":"freelancer","display_name":"Freelancer C (test)"}'),
  (tests.u('ca'),  'ca@example.test',  '{"account_type":"company","display_name":"Company A owner (test)"}'),
  (tests.u('cb'),  'cb@example.test',  '{"account_type":"company","display_name":"Company B owner (test)"}'),
  (tests.u('cu'),  'cu@example.test',  '{"account_type":"company","display_name":"Company U owner (test)"}'),
  (tests.u('cn'),  'cn@example.test',  '{"account_type":"company","display_name":"New company owner (test)"}'),
  (tests.u('adm'), 'adm@example.test', '{"account_type":"freelancer","display_name":"Moderator (test)"}');
update public.profiles set role = 'admin' where id = tests.u('adm'); -- ops-only path (server session)

insert into public.freelancer_profiles (freelancer_id, city, employment_status, headline) values
  (tests.u('fb'), 'Pune', 'student', 'Designer B (test)'), (tests.u('fc'), 'Delhi', 'unemployed', 'Writer C (test)');
insert into public.freelancer_private (freelancer_id, phone, age_years) values
  (tests.u('fb'), '+910000000002', 22), (tests.u('fc'), '+910000000003', 25);
insert into public.cv_versions (id, freelancer_id, storage_path, mime_type, size_bytes) values
  ('40000000-0000-4000-8000-00000000000b', tests.u('fb'), tests.u('fb') || '/cv-b.pdf', 'application/pdf', 1000);
update public.freelancer_private set current_cv_version_id = '40000000-0000-4000-8000-00000000000b' where freelancer_id = tests.u('fb');
update public.freelancer_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox'
 where freelancer_id = tests.u('fb');

insert into public.companies (id, owner_id, name, description, business_city) values
  ('10000000-0000-4000-8000-00000000000a', tests.u('ca'), 'Demo Company A (test)', 'Fictional company for tests', 'Mumbai'),
  ('10000000-0000-4000-8000-00000000000b', tests.u('cb'), 'Demo Company B (test)', 'Fictional company for tests', 'Chennai'),
  ('10000000-0000-4000-8000-00000000000c', tests.u('cu'), 'Unverified Company U (test)', 'Fictional company for tests', 'Jaipur');
insert into public.company_private (company_id, gstin, phone, contact_email, address_line) values
  ('10000000-0000-4000-8000-00000000000a', '99DEMOA0001D1Z9', '+910000000011', 'a@example.test', '1 Test Street (fictional)'),
  ('10000000-0000-4000-8000-00000000000b', '99DEMOB0002D1Z9', '+910000000012', 'b@example.test', '2 Test Street (fictional)'),
  ('10000000-0000-4000-8000-00000000000c', '99DEMOC0003D1Z9', '+910000000013', 'c@example.test', '3 Test Street (fictional)');
update public.company_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox'
 where company_id in ('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000b');

insert into public.skills (id, name, status) values
  ('30000000-0000-4000-8000-000000000001', 'Figma (test)', 'active'),
  ('30000000-0000-4000-8000-000000000002', 'Copywriting (test)', 'active'),
  ('30000000-0000-4000-8000-000000000003', 'Unreviewed skill (test)', 'pending');

-- Jobs created by the server session (JA1/JB1 open; others for state tests).
insert into public.jobs (id, company_id, title, description, deliverables, industry_id, role_id, experience_level,
                         job_type, pay_type, pay_structure, pay_min_paise, pay_max_paise, city, is_remote, deadline_at,
                         state, published_at)
select v.id, v.company_id, v.title,
       'Fictional test job description that is comfortably longer than fifty characters.',
       'A set of fictional deliverables', i.id, r.id, 'fresher', 'one_time_project', 'per_project', 'range', 500000, 900000,
       'Mumbai', false, now() + interval '30 days', v.state::public.job_state, now()
from (values
  ('20000000-0000-4000-8000-000000000001'::uuid, '10000000-0000-4000-8000-00000000000a'::uuid, 'Test job A1 (open)', 'open'),
  ('20000000-0000-4000-8000-000000000002'::uuid, '10000000-0000-4000-8000-00000000000b'::uuid, 'Test job B1 (open)', 'open'),
  ('20000000-0000-4000-8000-000000000003'::uuid, '10000000-0000-4000-8000-00000000000a'::uuid, 'Test job A closed', 'closed'),
  ('20000000-0000-4000-8000-000000000004'::uuid, '10000000-0000-4000-8000-00000000000a'::uuid, 'Test job A expired', 'open')
) as v(id, company_id, title, state)
join public.industries i on i.slug = 'design'
join public.job_roles r on r.industry_id = i.id and r.slug = 'ui_ux_designer';
update public.jobs set deadline_at = now() - interval '1 day' where id = '20000000-0000-4000-8000-000000000004';
insert into public.job_skills (job_id, skill_id, requirement) values
  ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'required'),
  ('20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'required');

-- ===========================================================================
-- 1. Signup trigger and role protection
-- ===========================================================================
select throws_ok($q$insert into auth.users (id, email, raw_user_meta_data)
  values (gen_random_uuid(), 'x1@example.test', '{"account_type":"admin"}')$q$,
  '22023', 'invalid_account_type', 'signup with account_type=admin is rejected');
select throws_ok($q$insert into auth.users (id, email, raw_user_meta_data)
  values (gen_random_uuid(), 'x2@example.test', '{}')$q$,
  '22023', 'invalid_account_type', 'signup without an account type is rejected');
select is((select role::text from public.profiles where id = tests.u('fa')), 'freelancer', 'freelancer signup gets role freelancer');
select is((select role::text from public.profiles where id = tests.u('ca')), 'company', 'company signup gets role company');
select is((select role::text from public.profiles where id = tests.u('adm')), 'admin', 'admin role exists only via the server path');
-- Editing user metadata after signup (users can do this through the Auth API) never changes the trusted role.
update auth.users set raw_user_meta_data = '{"account_type":"admin","role":"admin"}' where id = tests.u('fa');
select is((select role::text from public.profiles where id = tests.u('fa')), 'freelancer', 'changing user metadata after signup does not change the role');
update auth.users set raw_user_meta_data = '{"account_type":"freelancer","display_name":"Freelancer A (test)"}' where id = tests.u('fa');

select tests.act_as('fa');
select throws_ok($q$update public.profiles set role = 'admin' where id = tests.u('fa')$q$, '42501', null,
  'FA cannot change own role (column grant)');
select throws_ok($q$update public.profiles set account_state = 'active' where id = tests.u('fa')$q$, '42501', null,
  'FA cannot change account_state');
select lives_ok($q$update public.profiles set display_name = 'Freelancer A renamed (test)' where id = tests.u('fa')$q$,
  'FA can edit own display_name');
update public.profiles set display_name = 'HACKED' where id = tests.u('fb');
select is((select count(*)::int from public.profiles), 1, 'FA sees only own profile row');
reset role;
select is((select display_name from public.profiles where id = tests.u('fb')), 'Freelancer B (test)',
  'FA update on FBs profile affected no rows');
select is((select role::text from public.profiles where id = tests.u('fa')), 'freelancer', 'FA role unchanged');
select tests.act_as('ghost');
select is((select count(*)::int from public.profiles), 0, 'forged/unknown user id sees nothing');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, '42501', 'only_freelancers_can_apply',
  'a user id with no profile cannot apply');
reset role;

-- ===========================================================================
-- 2. Freelancer onboarding (PAN metadata, age, private data)
-- ===========================================================================
select tests.act_as('fa');
select throws_ok($q$insert into public.freelancer_profiles (freelancer_id, city, employment_status)
  values (tests.u('fb'), 'Forged', 'student')$q$, '42501', null, 'FA cannot create a profile with another user id');
select throws_ok($q$insert into public.companies (owner_id, name, description, business_city)
  values (tests.u('fa'), 'Freelancer as company', 'x', 'Pune')$q$, '42501', null, 'a freelancer cannot create a company');
select lives_ok($q$insert into public.freelancer_profiles (freelancer_id, city, employment_status, headline)
  values (tests.u('fa'), 'Pune', 'student', 'Designer A (test)')$q$, 'FA creates own freelancer profile');
select throws_ok($q$insert into public.freelancer_private (freelancer_id, phone, age_years)
  values (tests.u('fa'), '+910000000001', 17)$q$, '23514', 'minimum eligible age', 'age below the configured minimum is rejected');
select throws_ok($q$insert into public.freelancer_private (freelancer_id, phone, age_years)
  values (tests.u('fa'), '12345', 25)$q$, '23514', null, 'invalid phone format is rejected');
select lives_ok($q$insert into public.freelancer_private (freelancer_id, phone, age_years)
  values (tests.u('fa'), '+910000000001', 25)$q$, 'FA stores private phone/age');
select lives_ok($q$insert into public.cv_versions (freelancer_id, storage_path, mime_type, size_bytes)
  values (tests.u('fa'), tests.u('fa') || '/cv-a.pdf', 'application/pdf', 2000)$q$,
  'FA registers a CV version');
select set_config('t.cv_fa', (select id::text from public.cv_versions where freelancer_id = tests.u('fa')), false);
select throws_ok($q$insert into public.cv_versions (freelancer_id, storage_path, mime_type, size_bytes)
  values (tests.u('fa'), tests.u('fb') || '/cv-forged.pdf', 'application/pdf', 2000)$q$, '23514', null,
  'a CV path must start with the owners id');
select throws_ok($q$insert into public.cv_versions (freelancer_id, storage_path, mime_type, size_bytes)
  values (tests.u('fb'), tests.u('fb') || '/cv-x.pdf', 'application/pdf', 2000)$q$, '42501', null, 'FA cannot register a CV for FB');
select throws_ok($q$insert into public.cv_versions (freelancer_id, storage_path, mime_type, size_bytes)
  values (tests.u('fa'), tests.u('fa') || '/x.exe', 'application/x-msdownload', 2000)$q$, '23514', null, 'executable mime types are rejected');
select lives_ok($q$update public.freelancer_private set current_cv_version_id = current_setting('t.cv_fa')::uuid
  where freelancer_id = tests.u('fa')$q$, 'FA sets own current CV');
select throws_ok($q$update public.freelancer_private set current_cv_version_id = '40000000-0000-4000-8000-00000000000b'
  where freelancer_id = tests.u('fa')$q$, '42501', null, 'FA cannot point at FBs CV');
select is((select count(*)::int from public.freelancer_private), 1, 'FA sees only own private row');
select is((select count(*)::int from public.cv_versions), 1, 'FA sees only own CV versions');
reset role;

-- Verification state cannot be self-assigned
select tests.act_as('fa');
select throws_ok($q$update public.freelancer_verifications set state = 'verified' where freelancer_id = tests.u('fa')$q$,
  '42501', null, 'FA cannot mark own PAN as verified');
select throws_ok($q$insert into public.freelancer_verifications (freelancer_id, state) values (tests.u('fa'), 'verified')$q$,
  '42501', null, 'FA cannot insert a verification row');
select throws_ok($q$delete from public.freelancer_verifications where freelancer_id = tests.u('fa')$q$,
  '42501', null, 'FA cannot delete the verification row');
select is((select state::text from public.freelancer_verifications where freelancer_id = tests.u('fa')), 'not_started',
  'FA sees own verification state (not_started)');
select is((select count(*)::int from public.freelancer_verifications), 1, 'FA cannot see FBs verification row');
reset role;
select throws_ok($q$update public.freelancer_verifications set state = 'verified', provider = 'p', provider_reference = 'r',
  is_demo = true where freelancer_id = tests.u('fb')$q$, '23514', null, 'demo data can never become verified (CHECK)');
select throws_ok($q$update public.freelancer_verifications set state = 'verified' where freelancer_id = tests.u('fb')$q$,
  '23514', null, 'verified requires a provider and reference (CHECK)');
select throws_ok($q$update public.freelancer_verifications set result_meta = '{"pan":"AAAAA0000A"}' where freelancer_id = tests.u('fb')$q$,
  '23514', null, 'result_meta rejects keys outside the allow-list (no raw PAN)');
select lives_ok($q$update public.freelancer_verifications set result_meta = '{"name_match":true}' where freelancer_id = tests.u('fb')$q$,
  'allow-listed result_meta is accepted');
update public.freelancer_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox'
 where freelancer_id = tests.u('fa');

-- ===========================================================================
-- 3. Companies: ownership, private data, GST verification
-- ===========================================================================
select tests.act_as('cn');
select lives_ok($q$insert into public.companies (owner_id, name, description, business_city)
  values (tests.u('cn'), 'New Demo Company (test)', 'Fictional', 'Pune')$q$, 'a company user creates own company');
select throws_ok($q$insert into public.companies (owner_id, name, description, business_city)
  values (tests.u('cn'), 'Second company', 'Fictional', 'Pune')$q$, '23505', null, 'one company per owner (unique)');
select throws_ok($q$insert into public.companies (owner_id, name, description, business_city)
  values (tests.u('ca'), 'Forged owner', 'Fictional', 'Pune')$q$, '42501', null, 'CN cannot create a company owned by someone else');
reset role;

select tests.act_as('ca');
select throws_ok($q$update public.companies set owner_id = tests.u('cb') where id = '10000000-0000-4000-8000-00000000000a'$q$,
  '42501', null, 'CA cannot transfer company ownership');
select lives_ok($q$update public.companies set description = 'Updated fictional description' where id = '10000000-0000-4000-8000-00000000000a'$q$,
  'CA edits own company');
update public.companies set name = 'HACKED' where id = '10000000-0000-4000-8000-00000000000b';
select throws_ok($q$update public.company_private set gstin = '99DEMOZ0009D1Z9' where company_id = '10000000-0000-4000-8000-00000000000a'$q$,
  '42501', null, 'GSTIN cannot be changed by the user (would orphan the verification)');
select throws_ok($q$update public.company_verifications set state = 'verified' where company_id = '10000000-0000-4000-8000-00000000000a'$q$,
  '42501', null, 'CA cannot mark own GST as verified');
select throws_ok($q$insert into public.company_private (company_id, gstin, phone, contact_email, address_line)
  values ('10000000-0000-4000-8000-00000000000a', '99DEMOD0004D1Z9', '+910000000011', 'a@example.test', '1 Test Street')$q$,
  '23505', null, 'a company has exactly one private row');
select throws_ok($q$insert into public.company_private (company_id, gstin, phone, contact_email, address_line)
  values ('10000000-0000-4000-8000-00000000000b', '99DEMOD0004D1Z9', '+910000000011', 'a@example.test', '1 Test Street')$q$,
  '42501', null, 'CA cannot create private data for company B');
select is((select count(*)::int from public.company_private), 1, 'CA sees only own private company data');
select is((select count(*)::int from public.company_verifications), 1, 'CA sees only own verification row');
select throws_ok($q$select gstin from public.company_public$q$, '42703', null, 'company_public has no GSTIN column');
select is((select verification_badge from public.company_public where id = '10000000-0000-4000-8000-00000000000a'), 'demo_only',
  'demo verification shows a demo-only badge, never verified');
reset role;
select is((select name from public.companies where id = '10000000-0000-4000-8000-00000000000b'), 'Demo Company B (test)',
  'CA update on CBs company affected no rows');
select throws_ok($q$insert into public.company_private (company_id, gstin, phone, contact_email, address_line)
  values ('10000000-0000-4000-8000-00000000000c', 'NOTAGSTIN', '+910000000013', 'c@example.test', '3 Test Street')$q$,
  '23514', null, 'GSTIN format is checked by the database');
select throws_ok($q$update public.company_verifications set state = 'verified', provider = 'p', provider_reference = 'r', is_demo = true
  where company_id = '10000000-0000-4000-8000-00000000000a'$q$, '23514', null, 'demo GST data can never become verified (CHECK)');

select tests.act_as('fa');
select is((select count(*)::int from public.company_private), 0, 'a freelancer cannot read any company private data');
select is((select count(*)::int from public.company_verifications), 0, 'a freelancer cannot read company verifications');
select is((select count(*)::int from public.companies where name like '%(test)%'), 4, 'any authenticated user can read public company rows');
select throws_ok($q$select owner_id from public.companies$q$, '42501', null, 'owner_id is not selectable');
reset role;

-- ===========================================================================
-- 4. Anonymous access
-- ===========================================================================
select tests.act_anon();
select throws_ok($q$select * from public.jobs$q$, '42501', null, 'anon cannot read jobs');
select throws_ok($q$select * from public.job_feed$q$, '42501', null, 'anon cannot read the job feed');
select throws_ok($q$select * from public.profiles$q$, '42501', null, 'anon cannot read profiles');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, '42501', null, 'anon cannot call apply_to_job');
select throws_ok($q$insert into storage.objects (bucket_id, name) values ('cvs', 'x/y.pdf')$q$, '42501', null, 'anon cannot upload files');
reset role;

-- ===========================================================================
-- 5. Jobs: visibility, drafts, publish gate, lifecycle
-- ===========================================================================
select tests.act_as('fa');
select is((select count(*)::int from public.job_feed where company_id in ('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000b')), 2, 'FA feed shows only open, unexpired jobs (A1 and B1)');
select is((select count(*)::int from public.jobs where state in ('draft', 'closed')), 0, 'FA cannot see drafts or closed jobs');
select throws_ok($q$insert into public.jobs (company_id, title) values ('10000000-0000-4000-8000-00000000000a', 'Freelancer posting')$q$,
  '42501', null, 'a freelancer cannot post jobs');
reset role;

select tests.act_as('ca');
select is((select count(*)::int from public.jobs where company_id = '10000000-0000-4000-8000-00000000000b'), 0, 'CA cannot see CBs jobs');
select is((select count(*)::int from public.jobs where company_id = '10000000-0000-4000-8000-00000000000a'), 3, 'CA sees own jobs in every state');
select lives_ok($q$insert into public.jobs (company_id, title, client_request_id)
  values ('10000000-0000-4000-8000-00000000000a', 'Draft job D1 (test)', '50000000-0000-4000-8000-000000000001')$q$,
  'CA creates an incomplete draft');
select set_config('t.d1', (select id::text from public.jobs where title = 'Draft job D1 (test)'), false);
select throws_ok($q$insert into public.jobs (company_id, title, client_request_id)
  values ('10000000-0000-4000-8000-00000000000a', 'Draft job D1 (retry)', '50000000-0000-4000-8000-000000000001')$q$,
  '23505', null, 'a retried create with the same client_request_id is rejected (idempotency)');
select throws_ok($q$insert into public.jobs (company_id, title, state) values ('10000000-0000-4000-8000-00000000000a', 'Direct open', 'open')$q$,
  '42501', null, 'CA cannot insert a job directly as open');
select throws_ok($q$update public.jobs set state = 'open' where id = current_setting('t.d1')::uuid$q$,
  '42501', null, 'CA cannot flip a draft to open directly');
select throws_ok($q$update public.jobs set hires_count = 1 where id = '20000000-0000-4000-8000-000000000001'$q$,
  '42501', null, 'CA cannot edit hires_count');
select throws_ok($q$insert into public.jobs (company_id, title) values ('10000000-0000-4000-8000-00000000000b', 'Posting as B')$q$,
  '42501', null, 'CA cannot create jobs for company B');
select throws_ok($q$select public.publish_job(current_setting('t.d1')::uuid)$q$, '23514', null,
  'publishing without required skills / incomplete fields is rejected');
select lives_ok($q$update public.jobs set description = 'Fictional draft description that is comfortably longer than fifty characters.',
  deliverables = 'Fictional deliverables for the draft', industry_id = (select id from public.industries where slug = 'design'),
  role_id = (select id from public.job_roles where slug = 'graphic_designer'), experience_level = 'fresher',
  job_type = 'one_time_project', pay_type = 'per_project', pay_structure = 'range', pay_min_paise = 300000, pay_max_paise = 600000,
  is_remote = true, deadline_at = now() + interval '20 days'
  where id = current_setting('t.d1')::uuid$q$, 'CA completes the draft');
select throws_ok($q$update public.jobs set pay_structure = 'range', pay_min_paise = 900, pay_max_paise = 100
  where id = current_setting('t.d1')::uuid$q$, '23514', null, 'pay range must satisfy min <= max');
select throws_ok($q$insert into public.job_skills (job_id, skill_id) values (current_setting('t.d1')::uuid, '30000000-0000-4000-8000-000000000003')$q$,
  '23514', 'active skills', 'a pending (unmoderated) skill cannot be attached');
select lives_ok($q$insert into public.job_skills (job_id, skill_id, requirement)
  values (current_setting('t.d1')::uuid, '30000000-0000-4000-8000-000000000001', 'required')$q$, 'CA attaches an active required skill');
reset role;

select tests.act_as('cb');
select throws_ok($q$select public.publish_job(current_setting('t.d1')::uuid)$q$, 'P0002', 'not_found', 'CB cannot publish CAs draft');
select throws_ok($q$select public.close_job('20000000-0000-4000-8000-000000000001')$q$, 'P0002', 'not_found', 'CB cannot close CAs job');
update public.jobs set title = 'HACKED' where id = '20000000-0000-4000-8000-000000000001';
delete from public.jobs where id = current_setting('t.d1')::uuid;
reset role;
select is((select title from public.jobs where id = '20000000-0000-4000-8000-000000000001'), 'Test job A1 (open)', 'CB update on CAs job affected no rows');
select ok(exists (select 1 from public.jobs where id = current_setting('t.d1')::uuid), 'CB delete of CAs draft affected no rows');

-- Unverified company cannot publish
insert into public.jobs (id, company_id, title, description, deliverables, industry_id, role_id, experience_level, job_type, pay_type,
                         pay_structure, pay_min_paise, is_remote, deadline_at)
select '20000000-0000-4000-8000-0000000000d3', '10000000-0000-4000-8000-00000000000c', 'Draft by unverified U (test)',
       'Fictional draft description that is comfortably longer than fifty characters.', 'Fictional deliverables',
       i.id, r.id, 'fresher', 'one_time_project', 'per_project', 'fixed', 400000, true, now() + interval '10 days'
from public.industries i join public.job_roles r on r.industry_id = i.id and r.slug = 'graphic_designer' where i.slug = 'design';
insert into public.job_skills (job_id, skill_id) values ('20000000-0000-4000-8000-0000000000d3', '30000000-0000-4000-8000-000000000001');
select tests.act_as('cu');
select throws_ok($q$select public.publish_job('20000000-0000-4000-8000-0000000000d3')$q$, '42501', 'company_not_verified',
  'an unverified company cannot publish');
reset role;
select throws_ok($q$update public.jobs set state = 'open' where id = '20000000-0000-4000-8000-0000000000d3'$q$, '42501', 'company_not_verified',
  'the gate also binds server-side writes (trigger)');

-- Production mode: demo verification is not enough
update public.app_settings set value = 'false' where key = 'allow_demo_verification';
update public.app_settings set value = '"production"' where key = 'environment';
select tests.act_as('ca');
select throws_ok($q$select public.publish_job(current_setting('t.d1')::uuid)$q$, '42501', 'company_not_verified',
  'in production, demo verification does not unlock publishing');
reset role;
update public.app_settings set value = '"development"' where key = 'environment';
update public.app_settings set value = 'true' where key = 'allow_demo_verification';

select tests.act_as('ca');
select lives_ok($q$select public.publish_job(current_setting('t.d1')::uuid)$q$, 'a (demo-)verified company publishes outside production');
reset role;
select is((select state::text from public.jobs where id = current_setting('t.d1')::uuid), 'open', 'the published job is open');
select tests.act_as('ca');
select lives_ok($q$select public.close_job(current_setting('t.d1')::uuid)$q$, 'CA closes own open job');
reset role;
select is((select state::text from public.jobs where id = current_setting('t.d1')::uuid), 'closed', 'the job is closed');

-- ===========================================================================
-- 6. Applications: apply, duplicates, closed/expired, role and eligibility rules
-- ===========================================================================
select tests.act_as('fa');
select lives_ok($q$insert into public.user_preferences (user_id, job_filters) values (tests.u('fa'), '{"remote": true}')$q$, 'FA saves filters');
select throws_ok($q$update public.user_preferences set job_filters = '{"lat": 18.5, "lng": 73.8}' where user_id = tests.u('fa')$q$,
  '23514', 'precise location', 'precise coordinates cannot be stored in preferences');
select throws_ok($q$insert into public.applications (job_id, freelancer_id, cv_version_id)
  values ('20000000-0000-4000-8000-000000000001', tests.u('fa'), current_setting('t.cv_fa')::uuid)$q$,
  '42501', null, 'direct application inserts are impossible (RPC only)');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000003')$q$, '23514', 'job_not_open', 'cannot apply to a closed job');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000004')$q$, '23514', 'job_not_open', 'cannot apply once the deadline has passed');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-0000000000ff')$q$, 'P0002', 'job_not_found', 'unknown job');
reset role;

select tests.act_as('ca');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000002')$q$, '42501', 'only_freelancers_can_apply', 'a company cannot apply');
reset role;

-- FC: not verified, then verified without CV, then complete
select tests.act_as('fc');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, '42501', 'verification_required',
  'applying requires a verification state (not just a format check)');
reset role;
update public.freelancer_verifications set state = 'format_checked' where freelancer_id = tests.u('fc');
select tests.act_as('fc');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, '42501', 'verification_required',
  'a format check alone does not satisfy the verification gate');
reset role;
update public.freelancer_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox' where freelancer_id = tests.u('fc');
select tests.act_as('fc');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, '23514', 'cv_required', 'applying requires a CV');
reset role;
insert into public.cv_versions (id, freelancer_id, storage_path, mime_type, size_bytes) values
  ('40000000-0000-4000-8000-00000000000c', tests.u('fc'), tests.u('fc') || '/cv-c.pdf', 'application/pdf', 1000);
update public.freelancer_private set current_cv_version_id = '40000000-0000-4000-8000-00000000000c' where freelancer_id = tests.u('fc');

-- FB's portfolio (before applying so it lands in the snapshot) + a private item
insert into public.portfolio_items (id, freelancer_id, title, summary, contribution_role, visibility) values
  ('60000000-0000-4000-8000-00000000000b', tests.u('fb'), 'Shared work sample (test)', 'Fictional sample', 'Lead designer', 'application_only'),
  ('60000000-0000-4000-8000-00000000000c', tests.u('fb'), 'Private sample (test)', 'Fictional private sample', 'Designer', 'private');
insert into public.portfolio_media (id, item_id, freelancer_id, storage_path, mime_type, size_bytes, kind) values
  ('70000000-0000-4000-8000-00000000000b', '60000000-0000-4000-8000-00000000000b', tests.u('fb'),
   tests.u('fb') || '/60000000-0000-4000-8000-00000000000b/shared.png', 'image/png', 1000, 'image'),
  ('70000000-0000-4000-8000-00000000000c', '60000000-0000-4000-8000-00000000000c', tests.u('fb'),
   tests.u('fb') || '/60000000-0000-4000-8000-00000000000c/private.png', 'image/png', 1000, 'image');
insert into public.freelancer_skills (freelancer_id, skill_id, level) values
  (tests.u('fb'), '30000000-0000-4000-8000-000000000001', 'advanced'), (tests.u('fa'), '30000000-0000-4000-8000-000000000001', 'beginner');

-- Apply
select tests.act_as('fa');
select lives_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001', 'Happy to help')$q$, 'FA applies to A1');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, '23505', 'already_applied', 'a second application is blocked');
select is((select status::text from public.applications where job_id = '20000000-0000-4000-8000-000000000001'), 'applied', 'new application has status Applied');
select throws_ok($q$update public.applications set status = 'hired' where freelancer_id = tests.u('fa')$q$, '42501', null, 'FA cannot set own status');
select throws_ok($q$delete from public.applications where freelancer_id = tests.u('fa')$q$, '42501', null, 'FA cannot delete an application');
select throws_ok($q$select public.update_application_status((select id from public.applications limit 1), 'shortlisted')$q$,
  'P0002', 'not_found', 'FA cannot call the company status function');
select throws_ok($q$select public.hire_applicant((select id from public.applications limit 1))$q$, 'P0002', 'not_found',
  'FA cannot hire themselves');
select throws_ok($q$select public.open_application((select id from public.applications limit 1))$q$, 'P0002', 'not_found',
  'FA cannot mark their own application as viewed');
select is((select count(*)::int from public.application_status_history), 1, 'FA sees own status history (applied)');
select is((select count(*)::int from public.notifications where type = 'new_application'), 0, 'FA does not receive the company notification');
reset role;
select is((select count(*)::int from public.application_snapshots where application_id in (select id from public.applications where freelancer_id = tests.u('fa'))), 1, 'a snapshot was stored');

select tests.act_as('fb');
select lives_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, 'FB applies to A1');
select is((select count(*)::int from public.applications), 1, 'FB sees only own application');
select is((select count(*)::int from public.application_snapshots), 1, 'FB sees only own snapshot');
reset role;
select tests.act_as('fc');
select lives_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, 'FC applies to A1');
reset role;

select set_config('t.app_fa', (select id::text from public.applications where freelancer_id = tests.u('fa')), false);
select set_config('t.app_fb', (select id::text from public.applications where freelancer_id = tests.u('fb')), false);
select set_config('t.app_fc', (select id::text from public.applications where freelancer_id = tests.u('fc')), false);

-- Snapshot content and immutability
select is((select snapshot -> 'contact' ->> 'phone' from public.application_snapshots where application_id = current_setting('t.app_fa')::uuid),
  '+910000000001', 'snapshot carries the contact phone for the employer');
select ok((select not (snapshot ? 'age_years') and not (snapshot ? 'legal_name') and not (snapshot::text ~* '"pan')
  from public.application_snapshots where application_id = current_setting('t.app_fa')::uuid),
  'snapshot excludes age, legal name and any PAN data');
select ok((select jsonb_array_length(snapshot -> 'portfolio') = 1 from public.application_snapshots where application_id = current_setting('t.app_fb')::uuid),
  'FBs snapshot contains the shared item but not the private one');
select throws_ok($q$update public.application_snapshots set snapshot = '{}' where application_id = current_setting('t.app_fa')::uuid$q$,
  '42501', 'append-only', 'snapshots are immutable (even for server sessions)');
select throws_ok($q$delete from public.application_snapshots$q$, '42501', 'append-only', 'snapshots cannot be deleted');
select throws_ok($q$update public.application_status_history set reason = 'x'$q$, '42501', 'append-only', 'status history is append-only');
-- A later profile edit does not rewrite what was submitted
update public.freelancer_profiles set headline = 'Edited after applying' where freelancer_id = tests.u('fa');
select isnt((select snapshot ->> 'headline' from public.application_snapshots where application_id = current_setting('t.app_fa')::uuid),
  'Edited after applying', 'later profile edits do not change the submitted snapshot');

-- ===========================================================================
-- 7. Company review: visibility of applications, CV, contact, notes
-- ===========================================================================
select tests.act_as('ca');
select is((select count(*)::int from public.applications), 3, 'CA sees the 3 applications to its job');
select is((select count(*)::int from public.application_snapshots), 3, 'CA reads the snapshots (contact/CV info) of applicants');
select is((select count(*)::int from public.cv_versions), 3, 'CA can read the CV records of applicants to its job');
select is((select count(*)::int from public.freelancer_private), 0, 'CA cannot read freelancer private rows');
select is((select count(*)::int from public.freelancer_profiles), 0, 'application_only profiles are not readable by companies');
select is((select count(*)::int from public.freelancer_skills), 0, 'freelancer skills follow profile visibility');
select throws_ok($q$update public.applications set status = 'shortlisted' where id = current_setting('t.app_fa')::uuid$q$, '42501', null,
  'CA cannot update applications directly (RPC only)');
select is((select public.open_application(current_setting('t.app_fa')::uuid)::text), 'viewed', 'the first open marks the application viewed');
select is((select public.open_application(current_setting('t.app_fa')::uuid)::text), 'viewed', 'reopening keeps it viewed');
select is((select count(*)::int from public.application_status_history where application_id = current_setting('t.app_fa')::uuid), 2,
  'viewing is recorded exactly once (applied + viewed)');
select throws_ok($q$select public.update_application_status(current_setting('t.app_fa')::uuid, 'hired')$q$, '22023', null,
  'hiring goes through hire_applicant, not the status function');
select throws_ok($q$select public.update_application_status(current_setting('t.app_fa')::uuid, 'viewed')$q$, '22023', null,
  'viewed is set only by open_application');
select lives_ok($q$select public.update_application_status(current_setting('t.app_fa')::uuid, 'shortlisted', 'Strong portfolio')$q$,
  'CA shortlists a viewed application');
select lives_ok($q$select public.update_application_status(current_setting('t.app_fb')::uuid, 'rejected', 'Not a fit for this brief')$q$,
  'CA rejects an application (applied -> rejected)');
select throws_ok($q$select public.update_application_status(current_setting('t.app_fb')::uuid, 'shortlisted')$q$, '23514', 'invalid application transition',
  'rejected is terminal');
select lives_ok($q$insert into public.employer_private_notes (application_id, company_id, author_id, body)
  values (current_setting('t.app_fa')::uuid, '10000000-0000-4000-8000-00000000000a', tests.u('ca'), 'Private remark (test)')$q$,
  'CA stores a private note');
reset role;

select tests.act_as('cb');
select is((select count(*)::int from public.applications), 0, 'CB cannot see CAs applications');
select is((select count(*)::int from public.application_snapshots), 0, 'CB cannot read CAs applicant snapshots');
select is((select count(*)::int from public.cv_versions), 0, 'CB cannot read any applicants CV record');
select is((select count(*)::int from public.employer_private_notes), 0, 'CB cannot read CAs private notes');
select throws_ok($q$select public.open_application(current_setting('t.app_fa')::uuid)$q$, 'P0002', 'not_found', 'CB cannot open CAs applications');
select throws_ok($q$select public.update_application_status(current_setting('t.app_fa')::uuid, 'rejected')$q$, 'P0002', 'not_found', 'CB cannot reject CAs applicants');
select throws_ok($q$select public.hire_applicant(current_setting('t.app_fa')::uuid)$q$, 'P0002', 'not_found', 'CB cannot hire CAs applicants');
select throws_ok($q$insert into public.employer_private_notes (application_id, company_id, author_id, body)
  values (current_setting('t.app_fa')::uuid, '10000000-0000-4000-8000-00000000000b', tests.u('cb'), 'forged note')$q$,
  '42501', null, 'CB cannot attach a note to CAs application');
reset role;

select tests.act_as('fa');
select is((select count(*)::int from public.employer_private_notes), 0, 'the applicant cannot read employer private notes');
select is((select status::text from public.applications where id = current_setting('t.app_fa')::uuid), 'shortlisted', 'FA sees the shortlisted status');
select is((select count(*)::int from public.notifications where type = 'application_status_changed'), 2, 'FA is notified of viewed and shortlisted');
select throws_ok($q$update public.notifications set title = 'forged'$q$, '42501', null, 'notification content cannot be edited by users');
select throws_ok($q$insert into public.notifications (recipient_id, type, title, body, dedupe_key)
  values (tests.u('fa'), 'new_matching_job', 't', 'b', 'k')$q$, '42501', null, 'users cannot create notifications');
select lives_ok($q$update public.notifications set read_at = now()$q$, 'FA can mark own notifications as read');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from public.notifications where type = 'new_application'), 0, 'FB cannot read the companys notifications');
select is((select count(*)::int from public.notifications), 1, 'FB sees only own notification (rejected)');
reset role;
select tests.act_as('ca');
select is((select count(*)::int from public.notifications where type = 'new_application'), 3, 'CA received a new-application notification per applicant');
select is((select count(*)::int from public.notifications where recipient_id = tests.u('fa')), 0, 'CA cannot read freelancers notifications');
reset role;

-- ===========================================================================
-- 7b. Employer-facing applicant detail and list (get_applicant_detail / list_job_applicants)
-- ===========================================================================
select tests.act_as('ca');
select isnt(public.get_applicant_detail(current_setting('t.app_fa')::uuid), null, 'CA opens the detail of an applicant to its own job');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{application,status}', 'shortlisted', 'the detail carries the current status');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{application,note}', 'Happy to help', 'the application note is shown');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{candidate,display_name}', 'Freelancer A renamed (test)', 'the candidate name comes from the submitted snapshot');
select isnt(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{candidate,headline}', 'Edited after applying', 'later profile edits are not shown: the submitted snapshot is');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{candidate,contact,phone}', '+910000000001', 'contact phone is shown because the freelancer applied to this company');
select ok(not (public.get_applicant_detail(current_setting('t.app_fa')::uuid) -> 'candidate' -> 'contact' ? 'email'), 'the authentication e-mail is not part of the contact details');
select ok(public.get_applicant_detail(current_setting('t.app_fa')::uuid)::text !~* '(fa@example|age_years|legal_name|"pan|verification|provider|Private remark|current_cv_version)', 'the detail has no e-mail, age, legal name, PAN/verification data, private notes or CV pointer');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{job,skills,0,name}', 'Figma (test)', 'the job skill requirement is included for evidence');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{candidate,skills,0,level}', 'beginner', 'the candidate skill level (self-assessed) is shown');
select is(jsonb_array_length(public.get_applicant_detail(current_setting('t.app_fa')::uuid) -> 'history'), 3, 'the status history lists applied, viewed and shortlisted');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{actions,can_shortlist}', 'false', 'a shortlisted application cannot be shortlisted again');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{actions,can_hire}', 'true', 'a shortlisted application can be hired');
select is(public.get_applicant_detail(current_setting('t.app_fb')::uuid) #>> '{actions,can_hire}', 'false', 'a rejected application cannot be hired');
select is(public.get_applicant_detail(current_setting('t.app_fb')::uuid) #>> '{actions,can_reject}', 'false', 'a rejected application cannot be rejected again');
select is(public.get_applicant_detail(current_setting('t.app_fc')::uuid) #>> '{actions,can_shortlist}', 'false', 'an application that was not opened yet cannot be shortlisted (it must be viewed first)');
select is(public.get_applicant_detail(current_setting('t.app_fc')::uuid) #>> '{actions,can_reject}', 'true', 'an open application can be rejected');
select is(jsonb_array_length(public.get_applicant_detail(current_setting('t.app_fb')::uuid) #> '{candidate,portfolio}'), 1, 'only the shared portfolio item that was submitted is shown (not the private one)');
select is(public.get_applicant_detail(current_setting('t.app_fb')::uuid) #>> '{candidate,portfolio,0,media,0,ref}', tests.u('fb') || '/60000000-0000-4000-8000-00000000000b/shared.png', 'the media reference is returned because Storage allows this company to read it');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{cv,id}', current_setting('t.cv_fa'), 'the CV is the exact version selected for this application');
reset role;

-- the freelancer later uploads and selects a new CV: the application still points at the one submitted
insert into public.cv_versions (id, freelancer_id, storage_path, mime_type, size_bytes) values
  ('40000000-0000-4000-8000-0000000000a9', tests.u('fa'), tests.u('fa') || '/cv-a-newer.pdf', 'application/pdf', 1000);
update public.freelancer_private set current_cv_version_id = '40000000-0000-4000-8000-0000000000a9' where freelancer_id = tests.u('fa');
select tests.act_as('ca');
select is(public.get_applicant_detail(current_setting('t.app_fa')::uuid) #>> '{cv,id}', current_setting('t.cv_fa'), 'a newer CV does not replace the submitted one');

-- list: newest first, paginated, filterable, only own job
select is((public.list_job_applicants('20000000-0000-4000-8000-000000000001') ->> 'total')::int, 3, 'the list has the three real applicants');
select is(jsonb_array_length(public.list_job_applicants('20000000-0000-4000-8000-000000000001', null, 2, 0) -> 'items'), 2, 'the list is paginated');
select is(public.list_job_applicants('20000000-0000-4000-8000-000000000001', null, 2, 0) ->> 'has_more', 'true', 'the list says when there is more');
select is((public.list_job_applicants('20000000-0000-4000-8000-000000000001', 'rejected') ->> 'total')::int, 1, 'the list filters by status');
select ok(public.list_job_applicants('20000000-0000-4000-8000-000000000001')::text !~* '(phone|910000000|fa@example|cv_version|note)', 'list rows carry no contact details, CV or note');
select throws_ok($q$select public.list_job_applicants('20000000-0000-4000-8000-000000000002')$q$, 'P0002', 'not_found', 'CA cannot list applicants of company Bs job');
select throws_ok($q$select public.get_applicant_detail('00000000-0000-4000-8000-0000000000ee')$q$, 'P0002', 'not_found', 'an unknown application id looks exactly like a forbidden one');
reset role;

-- Company B, freelancers and anonymous callers are blocked
select tests.act_as('cb');
select throws_ok($q$select public.get_applicant_detail(current_setting('t.app_fa')::uuid)$q$, 'P0002', 'not_found', 'CB is blocked from CAs applicant detail');
select throws_ok($q$select public.list_job_applicants('20000000-0000-4000-8000-000000000001')$q$, 'P0002', 'not_found', 'CB is blocked from CAs applicant list');
reset role;
select tests.act_as('fa');
select throws_ok($q$select public.get_applicant_detail(current_setting('t.app_fa')::uuid)$q$, 'P0002', 'not_found', 'the applicant uses their own offers view, not the employer detail');
select throws_ok($q$select public.list_job_applicants('20000000-0000-4000-8000-000000000001')$q$, 'P0002', 'not_found', 'a freelancer cannot list applicants');
select is((select count(*)::int from public.applications), 1, 'a freelancer sees only their own application');
select is((select count(*)::int from public.application_snapshots), 1, 'a freelancer sees only their own snapshot');
select is((select count(*)::int from public.application_status_history), 3, 'a freelancer sees only their own status history');
reset role;
select tests.act_as('fc');
select is((select count(*)::int from public.applications where freelancer_id <> tests.u('fc')), 0, 'FC cannot see other applicants applications');
select throws_ok($q$select public.get_applicant_detail(current_setting('t.app_fa')::uuid)$q$, 'P0002', 'not_found', 'FC cannot open FAs application detail');
reset role;
select tests.act_anon();
select throws_ok($q$select public.get_applicant_detail('00000000-0000-4000-8000-0000000000ee')$q$, '42501', null, 'anonymous callers cannot call the applicant detail');
select throws_ok($q$select public.list_job_applicants('20000000-0000-4000-8000-000000000001')$q$, '42501', null, 'anonymous callers cannot list applicants');
reset role;

-- new snapshots (v2) never contain the authentication e-mail
select is((select schema_version::int from public.application_snapshots where application_id = current_setting('t.app_fa')::uuid), 2, 'snapshots are built with schema version 2');
select ok((select not (snapshot -> 'contact' ? 'email') and snapshot::text !~* 'fa@example' from public.application_snapshots where application_id = current_setting('t.app_fa')::uuid), 'the snapshot does not store the authentication e-mail');
-- Live profile visibility is the freelancer's choice
select tests.act_as('fa');
select lives_ok($q$update public.freelancer_profiles set profile_visibility = 'logged_in' where freelancer_id = tests.u('fa')$q$,
  'FA opts in to logged-in visibility');
reset role;
select tests.act_as('ca');
select is((select count(*)::int from public.freelancer_profiles), 1, 'opted-in profile becomes readable by companies');
select is((select count(*)::int from public.freelancer_private), 0, 'opt-in never exposes private data');
reset role;

-- Employer cannot rewrite the terms applicants saw
select tests.act_as('ca');
select throws_ok($q$update public.jobs set title = 'Changed after applicants (test)' where id = '20000000-0000-4000-8000-000000000001'$q$,
  '42501', 'locked', 'job terms are locked once applications exist');
reset role;

-- ===========================================================================
-- 8. Hiring: atomic, idempotent, capacity-safe; project tie-in
-- ===========================================================================
select tests.act_as('fb');
select throws_ok($q$select public.hire_applicant(current_setting('t.app_fa')::uuid)$q$, 'P0002', 'not_found', 'a freelancer cannot hire');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.hire_applicant(current_setting('t.app_fb')::uuid)$q$, '23514', 'invalid_state', 'a rejected applicant cannot be hired');
select lives_ok($q$select public.hire_applicant(current_setting('t.app_fa')::uuid)$q$, 'CA hires FA');
select is((select public.hire_applicant(current_setting('t.app_fa')::uuid)), (select id from public.projects limit 1),
  'retrying the hire returns the same project (no duplicate)');
select throws_ok($q$select public.hire_applicant(current_setting('t.app_fc')::uuid)$q$, '23514', 'job_not_open',
  'a filled one-opening job cannot hire a second person');
reset role;
select set_config('t.project', (select id::text from public.projects where application_id = current_setting('t.app_fa')::uuid), false);
select is((select count(*)::int from public.projects where application_id = current_setting('t.app_fa')::uuid), 1, 'exactly one project exists for the hired application');
select is((select state::text from public.jobs where id = '20000000-0000-4000-8000-000000000001'), 'filled', 'the job is filled at capacity');
select is((select hires_count::int from public.jobs where id = '20000000-0000-4000-8000-000000000001'), 1, 'hires_count was incremented once');
select is((select status::text from public.applications where id = current_setting('t.app_fa')::uuid), 'hired', 'application status is Hired');
select tests.act_as('fa');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000001')$q$, '23514', 'job_not_open', 'a filled job accepts no applications');
select is((select count(*)::int from public.notifications where type = 'application_status_changed'), 3,
  'FA was notified: viewed, shortlisted, hired');
reset role;
select throws_ok($q$insert into public.projects (application_id, job_id, company_id, freelancer_id, title, scope_snapshot)
  values (current_setting('t.app_fb')::uuid, '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-00000000000a', tests.u('fb'), 'x', '{}')$q$,
  '23514', 'hired application', 'a project cannot be created for a non-hired application');
select throws_ok($q$insert into public.projects (application_id, job_id, company_id, freelancer_id, title, scope_snapshot)
  values (current_setting('t.app_fa')::uuid, '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-00000000000a', tests.u('fa'), 'dup', '{}')$q$,
  '23505', null, 'a second project for the same application is impossible');
select throws_ok($q$update public.projects set scope_snapshot = '{}' where id = current_setting('t.project')::uuid$q$, '42501', 'immutable',
  'the scope snapshot is immutable');

-- Project visibility
select tests.act_as('fa');
select is((select count(*)::int from public.projects), 1, 'the hired freelancer sees the project');
select throws_ok($q$update public.projects set state = 'completed' where id = current_setting('t.project')::uuid$q$, '42501', null, 'no direct project updates');
select throws_ok($q$select public.set_project_state(current_setting('t.project')::uuid, 'active')$q$, 'P0002', 'not_found', 'the freelancer cannot change project state');
reset role;
select tests.act_as('ca');
select is((select count(*)::int from public.projects), 1, 'the owning company sees the project');
select throws_ok($q$insert into public.projects (application_id, job_id, company_id, freelancer_id, title, scope_snapshot)
  values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'x', '{}')$q$, '42501', null, 'no direct project inserts');
select throws_ok($q$select public.set_project_state(current_setting('t.project')::uuid, 'in_review')$q$, '23514', 'invalid project transition',
  'invalid project transitions are rejected');
select lives_ok($q$select public.set_project_state(current_setting('t.project')::uuid, 'active')$q$, 'CA activates the project');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from public.projects), 0, 'FB (non-member) cannot see the project');
reset role;
select tests.act_as('cb');
select is((select count(*)::int from public.projects), 0, 'CB cannot see CAs project');
select throws_ok($q$select public.set_project_state(current_setting('t.project')::uuid, 'cancelled')$q$, 'P0002', 'not_found', 'CB cannot cancel CAs project');
reset role;
select tests.act_as('fc');
select is((select count(*)::int from public.projects), 0, 'an unhired applicant cannot see the project');
reset role;
select tests.act_as('adm');
select is((select count(*)::int from public.projects), 0, 'admin has no default access to projects');
select is((select count(*)::int from public.applications), 0, 'admin has no default access to applications');
select is((select count(*)::int from public.freelancer_private), 0, 'admin has no default access to freelancer private data');
select is((select count(*)::int from public.company_private), 0, 'admin has no default access to company private data');
select is((select count(*)::int from public.profiles where display_name like '%(test)%'), 8, 'admin can list profiles (moderation)');
reset role;

-- ===========================================================================
-- 9. Workroom: tasks, milestones, files, deliverables, messages, activity
-- ===========================================================================
select tests.act_as('ca');
select lives_ok($q$insert into public.project_tasks (project_id, title, assignee_id, created_by)
  values (current_setting('t.project')::uuid, 'Draft the logo (test)', tests.u('fa'), tests.u('ca'))$q$, 'CA creates a task for FA');
select throws_ok($q$insert into public.project_tasks (project_id, title, assignee_id, created_by)
  values (current_setting('t.project')::uuid, 'Bad assignee', tests.u('fb'), tests.u('ca'))$q$, '23514', 'participant', 'a task cannot be assigned to an outsider');
select lives_ok($q$insert into public.project_milestones (project_id, title, created_by)
  values (current_setting('t.project')::uuid, 'M1 (test)', tests.u('ca'))$q$, 'CA creates a milestone');
reset role;
select tests.act_as('fa');
select throws_ok($q$insert into public.project_tasks (project_id, title, created_by)
  values (current_setting('t.project')::uuid, 'Freelancer task', tests.u('fa'))$q$, '42501', null, 'the freelancer cannot create tasks');
select lives_ok($q$update public.project_tasks set status = 'in_progress' where title = 'Draft the logo (test)'$q$, 'FA moves an assigned task to in_progress');
select throws_ok($q$update public.project_tasks set status = 'done' where title = 'Draft the logo (test)'$q$, '23514', 'invalid task transition', 'invalid task transitions are rejected');
select throws_ok($q$update public.project_tasks set title = 'Renamed by FA' where title = 'Draft the logo (test)'$q$, '42501', 'only change the status', 'FA may only change task status');
select throws_ok($q$update public.project_milestones set status = 'approved'$q$, '42501', null, 'FA cannot approve milestones');
select is((select count(*)::int from public.project_activity), 5,
  'activity recorded by triggers/RPCs: project created, activated, milestone created, task created, task status change');
reset role;

select tests.act_as('fb');
select is((select count(*)::int from public.project_tasks), 0, 'FB cannot read tasks');
select is((select count(*)::int from public.project_milestones), 0, 'FB cannot read milestones');
select is((select count(*)::int from public.project_activity), 0, 'FB cannot read activity');
select throws_ok($q$insert into public.project_messages (project_id, author_id, body)
  values (current_setting('t.project')::uuid, tests.u('fb'), 'intruder')$q$, '42501', null, 'FB cannot post messages');
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (current_setting('t.project')::uuid, tests.u('fb'), 'project-files', current_setting('t.project') || '/intruder.pdf', 'application/pdf', 10)$q$,
  '42501', null, 'FB cannot register project files');
update public.project_tasks set title = 'HACKED';
reset role;
select tests.act_as('cb');
select is((select count(*)::int from public.project_tasks), 0, 'CB cannot read tasks');
update public.project_tasks set title = 'HACKED';
delete from public.project_tasks;
reset role;
select is((select count(*)::int from public.project_tasks where title = 'Draft the logo (test)'), 1, 'outsiders could not alter or delete tasks');

-- Milestone flow (freelancer may only mark an in-progress milestone submitted)
select tests.act_as('ca');
select lives_ok($q$update public.project_milestones set status = 'in_progress' where title = 'M1 (test)'$q$, 'CA moves the milestone to in_progress');
reset role;
select tests.act_as('fa');
select lives_ok($q$update public.project_milestones set status = 'submitted' where title = 'M1 (test)'$q$, 'FA marks it submitted');
reset role;

-- Files and deliverables
select tests.act_as('fa');
select lives_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (current_setting('t.project')::uuid, tests.u('fa'), 'deliverables',
          current_setting('t.project') || '/d1/v1-a1.pdf', 'application/pdf', 5000)$q$, 'FA registers a deliverable file');
select set_config('t.file1', (select id::text from public.project_files where storage_path like '%/d1/v1-a1.pdf'), false);
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (current_setting('t.project')::uuid, tests.u('fa'), 'deliverables', 'someone-elses-folder/file.pdf', 'application/pdf', 5000)$q$,
  '23514', null, 'a file path must live under its project');
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (current_setting('t.project')::uuid, tests.u('ca'), 'deliverables', current_setting('t.project') || '/forged.pdf', 'application/pdf', 5000)$q$,
  '42501', null, 'uploader_id cannot be forged');
reset role;
select tests.act_as('ca');
select lives_ok($q$insert into public.deliverables (project_id, title, created_by)
  values (current_setting('t.project')::uuid, 'Logo pack (test)', tests.u('ca'))$q$, 'CA defines a deliverable');
select set_config('t.deliv', (select id::text from public.deliverables where title = 'Logo pack (test)'), false);
select throws_ok($q$select public.submit_deliverable(current_setting('t.deliv')::uuid, 'link', null, 'https://example.test/x')$q$,
  'P0002', 'not_found', 'the company cannot submit deliverables');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from public.deliverables), 0, 'FB cannot read deliverables');
select throws_ok($q$select public.submit_deliverable(current_setting('t.deliv')::uuid, 'link', null, 'https://example.test/x')$q$,
  'P0002', 'not_found', 'FB cannot submit a deliverable');
reset role;
select tests.act_as('fa');
select throws_ok($q$select public.submit_deliverable(current_setting('t.deliv')::uuid, 'file', null, null)$q$, '23514', 'invalid_file',
  'a file submission needs a registered file');
select throws_ok($q$select public.submit_deliverable(current_setting('t.deliv')::uuid, 'link', null, 'http://insecure.example.test')$q$,
  '23514', null, 'links must be https');
select lives_ok($q$select public.submit_deliverable(current_setting('t.deliv')::uuid, 'file', current_setting('t.file1')::uuid, null, 'First draft')$q$,
  'FA submits version 1');
select throws_ok($q$select public.submit_deliverable(current_setting('t.deliv')::uuid, 'link', null, 'https://example.test/x')$q$,
  '23514', 'not_accepting_submissions', 'no new version while one awaits review');
select throws_ok($q$update public.project_files set deleted_at = now() where id = current_setting('t.file1')::uuid$q$,
  '23503', 'referenced', 'a submitted file cannot be removed');
select throws_ok($q$update public.deliverable_versions set note = 'edited'$q$, '42501', null, 'versions cannot be edited by users');
reset role;
select throws_ok($q$update public.deliverable_versions set note = 'edited'$q$, '42501', 'append-only', 'versions are immutable even for server sessions');
select throws_ok($q$delete from public.deliverable_versions$q$, '42501', 'append-only', 'versions cannot be deleted');

select tests.act_as('fa');
select throws_ok($q$select public.review_deliverable((select id from public.deliverable_versions limit 1), 'approved')$q$, 'P0002', 'not_found',
  'the freelancer cannot review their own work');
reset role;
select tests.act_as('cb');
select throws_ok($q$select public.review_deliverable((select id from public.deliverable_versions limit 1), 'approved')$q$, 'P0002', 'not_found',
  'another company cannot review');
reset role;
select set_config('t.ver1', (select id::text from public.deliverable_versions where version_no = 1 and deliverable_id = current_setting('t.deliv')::uuid), false);
select tests.act_as('ca');
select throws_ok($q$select public.review_deliverable(current_setting('t.ver1')::uuid, 'changes_requested', 'too short')$q$, '23514', null,
  'requesting changes needs real feedback');
select lives_ok($q$select public.review_deliverable(current_setting('t.ver1')::uuid, 'changes_requested', 'Please revise the colour palette and resubmit.')$q$,
  'CA requests changes with feedback');
reset role;
select is((select state::text from public.deliverables where id = current_setting('t.deliv')::uuid), 'changes_requested', 'deliverable awaits a new version');
select is((select state::text from public.projects where id = current_setting('t.project')::uuid), 'revision_requested', 'project state is revision_requested');
select tests.act_as('fa');
select lives_ok($q$select public.submit_deliverable(current_setting('t.deliv')::uuid, 'link', null, 'https://www.figma.com/file/v2', 'Revised')$q$,
  'FA submits version 2 as a NEW version');
select is((select count(*)::int from public.deliverable_versions), 2, 'both versions are kept');
select is((select count(*)::int from public.deliverable_reviews), 1, 'the earlier review and feedback remain visible');
reset role;
select set_config('t.ver2', (select id::text from public.deliverable_versions where version_no = 2 and deliverable_id = current_setting('t.deliv')::uuid), false);
select tests.act_as('ca');
select throws_ok($q$select public.review_deliverable(current_setting('t.ver1')::uuid, 'approved')$q$, '23514', 'stale_version', 'an old version cannot be approved');
select lives_ok($q$select public.review_deliverable(current_setting('t.ver2')::uuid, 'approved')$q$, 'CA approves version 2');
reset role;
select is((select approved_version_id::text from public.deliverables where id = current_setting('t.deliv')::uuid),
  current_setting('t.ver2'), 'version 2 is recorded as the approved version');
select throws_ok($q$update public.deliverable_reviews set feedback = 'rewritten'$q$, '42501', 'append-only', 'reviews are immutable');

-- Messages and activity
select tests.act_as('fa');
select lives_ok($q$insert into public.project_messages (project_id, author_id, body)
  values (current_setting('t.project')::uuid, tests.u('fa'), 'Hello from FA (test)')$q$, 'FA posts a message');
select throws_ok($q$insert into public.project_messages (project_id, author_id, body)
  values (current_setting('t.project')::uuid, tests.u('ca'), 'forged author')$q$, '42501', null, 'message author cannot be forged');
select throws_ok($q$insert into public.project_activity (project_id, action, summary)
  values (current_setting('t.project')::uuid, 'task_created', 'forged')$q$, '42501', null, 'clients cannot write activity');
select ok((select count(*) > 0 from public.project_activity), 'participants can read activity');
reset role;
select tests.act_as('ca');
select lives_ok($q$insert into public.project_messages (project_id, author_id, body)
  values (current_setting('t.project')::uuid, tests.u('ca'), 'Reply from CA (test)')$q$, 'CA posts a message');
update public.project_messages set body = 'tampered' where author_id = tests.u('fa');
reset role;
select is((select body from public.project_messages where author_id = tests.u('fa')), 'Hello from FA (test)', 'CA cannot edit FAs message');
select throws_ok($q$update public.project_activity set summary = 'x'$q$, '42501', 'append-only', 'activity is immutable');
select ok((select count(*) >= 6 from public.project_activity where project_id = current_setting('t.project')::uuid),
  'activity captured the lifecycle (created, state, task, file, submit, review)');
select tests.act_as('fb');
select is((select count(*)::int from public.project_messages), 0, 'FB cannot read project messages');
select is((select count(*)::int from public.deliverable_versions), 0, 'FB cannot read deliverable versions');
select is((select count(*)::int from public.project_files), 0, 'FB cannot read project files');
reset role;

-- ===========================================================================
-- 10. Storage policies (checked while the project is still writable)
-- ===========================================================================
insert into storage.objects (bucket_id, name, owner) values
  ('cvs', tests.u('fa') || '/cv-a.pdf', tests.u('fa')),
  ('cvs', tests.u('fb') || '/cv-b.pdf', tests.u('fb')),
  ('portfolio-private', tests.u('fb') || '/60000000-0000-4000-8000-00000000000b/shared.png', tests.u('fb')),
  ('portfolio-private', tests.u('fb') || '/60000000-0000-4000-8000-00000000000c/private.png', tests.u('fb')),
  ('deliverables', current_setting('t.project') || '/d1/v1-a1.pdf', tests.u('fa'));

select tests.act_as('fa');
select is((select count(*)::int from storage.objects where bucket_id = 'cvs'), 1, 'FA reads only own CV object');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private'), 0, 'FA cannot read FBs portfolio files');
select is((select count(*)::int from storage.objects where bucket_id = 'deliverables'), 1, 'the hired freelancer reads the deliverable file');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner) values ('cvs', tests.u('fa') || '/never-registered.pdf', tests.u('fa'))$q$,
  '42501', null, 'upload without a pre-registered CV row is refused');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner) values ('cvs', tests.u('fb') || '/cv-b2.pdf', tests.u('fa'))$q$,
  '42501', null, 'upload into another users folder is refused');
select lives_ok($q$insert into public.cv_versions (freelancer_id, storage_path, mime_type, size_bytes)
  values (tests.u('fa'), tests.u('fa') || '/cv-a3.pdf', 'application/pdf', 100)$q$, 'FA registers a new CV path');
select lives_ok($q$insert into storage.objects (bucket_id, name, owner) values ('cvs', tests.u('fa') || '/cv-a3.pdf', tests.u('fa'))$q$,
  'upload to the registered path succeeds');
update storage.objects set name = tests.u('fa') || '/renamed.pdf' where bucket_id = 'cvs' and name = tests.u('fa') || '/cv-a.pdf';
delete from storage.objects where bucket_id = 'cvs' and name = tests.u('fa') || '/cv-a.pdf';
reset role;
select ok(exists (select 1 from storage.objects where bucket_id = 'cvs' and name = tests.u('fa') || '/cv-a.pdf'),
  'clients cannot rename or delete stored CV objects');

select tests.act_as('fb');
select is((select count(*)::int from storage.objects where bucket_id = 'cvs' and name like tests.u('fa') || '/%'), 0, 'FB cannot read FAs CV');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private'), 2, 'FB reads own portfolio files');
select is((select count(*)::int from storage.objects where bucket_id = 'deliverables'), 0, 'FB cannot read project deliverables');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner) values ('deliverables', current_setting('t.project') || '/d1/v1-a1.pdf', tests.u('fb'))$q$,
  '42501', null, 'FB cannot upload into a project it does not belong to');
reset role;

select tests.act_as('ca');
select is((select count(*)::int from storage.objects where bucket_id = 'cvs' and name = tests.u('fa') || '/cv-a.pdf'), 1,
  'CA reads the CV of an applicant to its job');
select is((select count(*)::int from storage.objects where bucket_id = 'cvs' and name = tests.u('fb') || '/cv-b.pdf'), 1,
  'CA reads FBs CV (FB applied to CAs job)');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private' and name like '%/shared.png'), 1,
  'CA reads a portfolio file included in an applicants snapshot');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private' and name like '%/private.png'), 0,
  'CA cannot read a private portfolio file');
select is((select count(*)::int from storage.objects where bucket_id = 'deliverables'), 1, 'the owning company reads deliverable files');
select lives_ok($q$insert into storage.objects (bucket_id, name, owner)
  values ('company-logos', '10000000-0000-4000-8000-00000000000a/logo.png', tests.u('ca'))$q$, 'CA uploads its own company logo');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner)
  values ('company-logos', '10000000-0000-4000-8000-00000000000b/logo.png', tests.u('ca'))$q$, '42501', null, 'CA cannot upload a logo for company B');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner) values ('company-logos', 'not-a-uuid/logo.png', tests.u('ca'))$q$,
  '42501', null, 'a non-uuid logo path is refused');
reset role;

select tests.act_as('cb');
select is((select count(*)::int from storage.objects where bucket_id = 'cvs'), 0, 'CB cannot read any applicant CV of company A');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private'), 0, 'CB cannot read portfolio files');
select is((select count(*)::int from storage.objects where bucket_id = 'deliverables'), 0, 'CB cannot read deliverable files');
reset role;

-- project-files bucket: register-before-upload
select tests.act_as('fa');
select lives_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (current_setting('t.project')::uuid, tests.u('fa'), 'project-files',
          current_setting('t.project') || '/f2/spec.pdf', 'application/pdf', 100)$q$, 'FA registers a project file');
select lives_ok($q$insert into storage.objects (bucket_id, name, owner)
  values ('project-files', current_setting('t.project') || '/f2/spec.pdf', tests.u('fa'))$q$, 'FA uploads to the registered project path');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner)
  values ('project-files', current_setting('t.project') || '/f2/unregistered.pdf', tests.u('fa'))$q$, '42501', null,
  'a project path must be registered first (client path alone is not trusted)');
reset role;
select tests.act_as('ca');
select is((select count(*)::int from storage.objects where bucket_id = 'project-files'), 1, 'the owning company reads project files');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from storage.objects where bucket_id = 'project-files'), 0, 'a non-member cannot read project files');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner)
  values ('project-files', current_setting('t.project') || '/f2/spec.pdf', tests.u('fb'))$q$, '42501', null,
  'a non-member cannot reuse a registered path');
reset role;

-- ===========================================================================
-- 11. Closed projects are read-only
-- ===========================================================================
select tests.act_as('ca');
select lives_ok($q$select public.set_project_state(current_setting('t.project')::uuid, 'completed')$q$, 'CA completes the project');
select throws_ok($q$insert into public.project_tasks (project_id, title, created_by) values (current_setting('t.project')::uuid, 'late', tests.u('ca'))$q$,
  '23514', 'read-only', 'no new tasks after completion');
select throws_ok($q$select public.set_project_state(current_setting('t.project')::uuid, 'active')$q$, '23514', null, 'a completed project cannot be reopened');
reset role;
select tests.act_as('fa');
select throws_ok($q$insert into public.project_messages (project_id, author_id, body)
  values (current_setting('t.project')::uuid, tests.u('fa'), 'late message')$q$, '23514', 'read-only', 'no new messages after completion');
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (current_setting('t.project')::uuid, tests.u('fa'), 'project-files', current_setting('t.project') || '/late.pdf', 'application/pdf', 10)$q$,
  '23514', 'read-only', 'no new files after completion');
reset role;

-- ===========================================================================
-- 11b. Onboarding data: experience, skills, interests, and CV privacy
--      BEFORE any application (freelancer D never applies anywhere)
-- ===========================================================================
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('fd'), 'fd@example.test', '{"account_type":"freelancer","display_name":"Freelancer D (test)"}');
insert into public.freelancer_profiles (freelancer_id, city, employment_status) values (tests.u('fd'), 'Nagpur', 'student');
insert into public.freelancer_private (freelancer_id, phone, age_years) values (tests.u('fd'), '+910000000004', 21);
insert into public.cv_versions (id, freelancer_id, storage_path, mime_type, size_bytes) values
  ('40000000-0000-4000-8000-00000000000d', tests.u('fd'), tests.u('fd') || '/cv-d.pdf', 'application/pdf', 1000);
update public.freelancer_private set current_cv_version_id = '40000000-0000-4000-8000-00000000000d' where freelancer_id = tests.u('fd');
insert into storage.objects (bucket_id, name, owner) values ('cvs', tests.u('fd') || '/cv-d.pdf', tests.u('fd'));

select tests.act_as('fd');
select is((select count(*)::int from public.cv_versions), 1, 'FD sees own CV record');
select is((select count(*)::int from storage.objects where bucket_id = 'cvs'), 1, 'FD reads own CV file');
select lives_ok($q$insert into public.experience_entries (freelancer_id, title, start_date, is_current)
  values (tests.u('fd'), 'Intern (test)', date '2025-06-01', true)$q$, 'FD adds an experience entry');
select throws_ok($q$insert into public.experience_entries (freelancer_id, title, start_date, end_date)
  values (tests.u('fd'), 'Bad dates', date '2025-06-01', date '2025-01-01')$q$, '23514', null, 'an end date before the start date is rejected');
select throws_ok($q$insert into public.experience_entries (freelancer_id, title, start_date) values (tests.u('fa'), 'Forged owner', date '2025-06-01')$q$,
  '42501', null, 'FD cannot add experience for FA');
select lives_ok($q$insert into public.freelancer_interests (freelancer_id, industry_id)
  select tests.u('fd'), id from public.industries where slug = 'design'$q$, 'FD saves an interested field');
select lives_ok($q$insert into public.skills (name, suggested_by) values ('Underwater basket weaving (test)', tests.u('fd'))$q$, 'FD suggests a new skill');
select is((select status::text from public.skills where name = 'Underwater basket weaving (test)'), 'pending', 'a suggested skill is pending, not active');
select lives_ok($q$insert into public.freelancer_skills (freelancer_id, skill_id)
  select tests.u('fd'), id from public.skills where name = 'Underwater basket weaving (test)'$q$, 'FD can list their own pending skill');
select throws_ok($q$insert into public.skills (name, suggested_by, status) values ('Self-approved skill', tests.u('fd'), 'active')$q$,
  '42501', null, 'a user cannot create an already-active skill');
select throws_ok($q$update public.skills set status = 'active' where name = 'Underwater basket weaving (test)'$q$, '42501', null, 'a user cannot approve a skill');
reset role;

select tests.act_as('fa');
select is((select count(*)::int from public.experience_entries where freelancer_id = tests.u('fd')), 0, 'FA cannot read FDs experience');
update public.experience_entries set title = 'HACKED' where freelancer_id = tests.u('fd');
delete from public.experience_entries where freelancer_id = tests.u('fd');
select is((select count(*)::int from public.skills where name = 'Underwater basket weaving (test)'), 0, 'another freelancers pending skill is invisible');
select is((select count(*)::int from public.freelancer_interests where freelancer_id = tests.u('fd')), 0, 'FA cannot read FDs interests');
select is((select count(*)::int from public.cv_versions where freelancer_id = tests.u('fd')), 0, 'FA cannot see FDs CV record');
select is((select count(*)::int from storage.objects where name like tests.u('fd') || '/%'), 0, 'FA cannot read FDs CV file');
select throws_ok($q$update public.freelancer_private set current_cv_version_id = '40000000-0000-4000-8000-00000000000d' where freelancer_id = tests.u('fa')$q$,
  '42501', null, 'FA cannot set FDs CV as their own current CV');
reset role;
select is((select title from public.experience_entries where freelancer_id = tests.u('fd')), 'Intern (test)', 'FA could not edit or delete FDs experience');

-- a company (A) that FD never applied to cannot reach FDs CV, profile, experience or contact details
select tests.act_as('ca');
select is((select count(*)::int from public.cv_versions where freelancer_id = tests.u('fd')), 0, 'CA cannot see the CV record of a freelancer who did not apply');
select is((select count(*)::int from storage.objects where name like tests.u('fd') || '/%'), 0, 'CA cannot read the CV file of a freelancer who did not apply');
select is((select count(*)::int from public.experience_entries where freelancer_id = tests.u('fd')), 0, 'CA cannot read FDs experience');
select is((select count(*)::int from public.freelancer_private where freelancer_id = tests.u('fd')), 0, 'CA cannot read FDs phone or age');
select is((select count(*)::int from public.freelancer_profiles where freelancer_id = tests.u('fd')), 0, 'CA cannot read FDs profile (application_only)');
reset role;
select tests.act_as('cb');
select is((select count(*)::int from storage.objects where name like tests.u('fd') || '/%'), 0, 'CB cannot read FDs CV file either');
reset role;

-- the minimum age is configuration, never a silent default: without it no age can be stored
delete from public.app_settings where key = 'min_freelancer_age';
select throws_ok($q$update public.freelancer_private set age_years = 30 where freelancer_id = tests.u('fd')$q$, '55000', 'min_freelancer_age is not configured', 'an age cannot be stored until the minimum age is configured');
insert into public.app_settings (key, value) values ('min_freelancer_age', '18');
select throws_ok($q$update public.freelancer_private set age_years = 17 where freelancer_id = tests.u('fd')$q$, '23514', 'minimum eligible age', 'an age below the configured minimum is refused');

-- replacing a CV never changes what an earlier application references
select is((select cv_version_id from public.applications where id = current_setting('t.app_fa')::uuid), current_setting('t.cv_fa')::uuid,
  'the application still references the CV version that was submitted');
select throws_ok($q$update public.cv_versions set storage_path = 'x/y.pdf' where id = current_setting('t.cv_fa')::uuid$q$, '42501', null, 'a submitted CV version is immutable (as a server session)');
-- ===========================================================================
-- 11c. Company onboarding: my_company / save_company_details, verification
--      invalidation, the publication gate for every state, social links
-- ===========================================================================
select set_config('t.cn', (select id::text from public.companies where owner_id = tests.u('cn')), false);
select tests.act_as('cn');
select is((public.my_company() ->> 'name'), 'New Demo Company (test)', 'my_company returns the callers own company');
select is((public.my_company() -> 'verification' ->> 'state'), 'not_started', 'a new company has a not_started verification');
select ok((public.my_company() ->> 'gstin') is null, 'no GSTIN is stored before the details are saved');
select is((public.my_company() ->> 'can_publish')::boolean, false, 'a new company cannot publish');
select throws_ok($q$select public.save_company_details('New Demo Company (test)', 'Fictional description', 'Pune', 'BADGSTIN', '+910000000014', 'cn@example.test', '5 Test Road (fictional)')$q$,
  '23514', null, 'an invalid GSTIN format is refused by the database');
select throws_ok($q$select public.save_company_details('New Demo Company (test)', 'Fictional description', 'Pune', '99DEMOA0001D1Z9', '+910000000014', 'cn@example.test', '5 Test Road (fictional)')$q$,
  '23505', 'gstin_already_registered', 'a GSTIN registered to another company is refused');
select lives_ok($q$select public.save_company_details('New Demo Company (test)', 'Fictional description', 'Pune', '99DEMOE0005D1Z9', '+910000000014', 'cn@example.test', '5 Test Road (fictional)')$q$,
  'CN saves the required company details');
select is((public.my_company() ->> 'gstin'), '99DEMOE0005D1Z9', 'the owner can read their own GSTIN');
select is((select count(*)::int from public.company_private), 1, 'the private row exists for the owner only');
select throws_ok($q$select public.save_company_details('X', 'd', 'Pune', '99DEMOE0005D1Z9', '+910000000014', 'cn@example.test', '5 Test Road')$q$,
  '23514', null, 'a one-character company name is refused');
select throws_ok($q$select public.save_company_details('Name', 'd', 'Pune', '99DEMOE0005D1Z9', '12345', 'cn@example.test', '5 Test Road')$q$,
  '23514', null, 'an invalid phone number is refused');
reset role;

select tests.act_as('fa');
select throws_ok($q$select public.save_company_details('Freelancer Co', 'd', 'Pune', '99DEMOF0006D1Z9', '+910000000015', 'x@example.test', '1 Road')$q$,
  '42501', 'only_companies_can_register', 'a freelancer cannot register a company');
select ok(public.my_company() is null, 'a freelancer has no company');
reset role;
select tests.act_as('ca');
select is((public.my_company() ->> 'name'), 'Demo Company A (test)', 'CA sees only its own company, never CNs or CBs');
reset role;
select is((select name from public.companies where owner_id = tests.u('cb')), 'Demo Company B (test)', 'CBs company was not touched by anyone elses saves');

-- changing what was verified invalidates the verification
update public.company_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox' where company_id = current_setting('t.cn')::uuid;
select tests.act_as('cn');
select lives_ok($q$update public.companies set name = 'Renamed Co (test)' where id = current_setting('t.cn')::uuid$q$, 'the owner edits the company name directly');
reset role;
select is((select state::text from public.company_verifications where company_id = current_setting('t.cn')::uuid), 'not_started',
  'renaming the company invalidates a demo verification');
update public.company_verifications set state = 'failed', failure_code = 'name_mismatch' where company_id = current_setting('t.cn')::uuid;
select tests.act_as('cn');
select lives_ok($q$select public.save_company_details('Renamed Co (test)', 'Fictional description', 'Pune', '99DEMOG0007D1Z9', '+910000000014', 'cn@example.test', '5 Test Road (fictional)')$q$,
  'the owner corrects the GSTIN');
reset role;
select is((select state::text from public.company_verifications where company_id = current_setting('t.cn')::uuid), 'not_started',
  'changing the GSTIN resets a failed verification');
update public.company_verifications set state = 'pending', provider = 'demo-sandbox', is_demo = true where company_id = current_setting('t.cn')::uuid;
select tests.act_as('cn');
select throws_ok($q$select public.save_company_details('Renamed Co (test)', 'Fictional description', 'Pune', '99DEMOH0008D1Z9', '+910000000014', 'cn@example.test', '5 Test Road (fictional)')$q$,
  '55006', 'verification_in_progress', 'the GSTIN cannot change while a verification is pending');
select lives_ok($q$select public.save_company_details('Renamed Co (test)', 'New description', 'Pune', '99DEMOG0007D1Z9', '+910000000014', 'cn@example.test', '5 Test Road (fictional)')$q$,
  'other details can still be edited while pending');
reset role;
select is((select state::text from public.company_verifications where company_id = current_setting('t.cn')::uuid), 'pending', 'a pending verification survives unrelated edits');

-- the publication gate: only a real verification (or a demo outside production) passes
update public.company_verifications set is_demo = false, provider = null where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), false, 'pending cannot publish');
update public.company_verifications set state = 'format_checked' where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), false, 'format_checked cannot publish');
update public.company_verifications set state = 'failed' where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), false, 'failed cannot publish');
update public.company_verifications set state = 'needs_support' where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), false, 'needs_support cannot publish');
update public.company_verifications set state = 'unavailable' where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), false, 'unavailable (provider not configured) cannot publish');
update public.company_verifications set state = 'not_started' where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), false, 'not_started cannot publish');
update public.company_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox' where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), true, 'demo_verified can publish only outside production with the demo flag');
select is((select verification_badge from public.company_public where id = current_setting('t.cn')::uuid), 'demo_only', 'a demo verification yields only a demo-only badge, never verified');
update public.app_settings set value = 'false' where key = 'allow_demo_verification';
update public.app_settings set value = '"production"' where key = 'environment';
select is(public.company_can_publish(current_setting('t.cn')::uuid), false, 'demo_verified cannot publish in production');
update public.company_verifications set state = 'verified', is_demo = false, provider = 'real-provider', provider_reference = 'txn-1' where company_id = current_setting('t.cn')::uuid;
select is(public.company_can_publish(current_setting('t.cn')::uuid), true, 'a real verified state can publish in production');
update public.app_settings set value = '"development"' where key = 'environment';
update public.app_settings set value = 'true' where key = 'allow_demo_verification';
select tests.act_as('cn');
select is((public.my_company() ->> 'can_publish')::boolean, true, 'my_company reports the same gate result to the owner');
reset role;

-- optional social links: https only, at most five, owner only
select tests.act_as('ca');
select lives_ok($q$update public.companies set social_links = array['https://www.linkedin.com/company/demo-a-test'] where id = '10000000-0000-4000-8000-00000000000a'$q$, 'CA sets https social links');
select throws_ok($q$update public.companies set social_links = array['http://insecure.example.test'] where id = '10000000-0000-4000-8000-00000000000a'$q$, '23514', null, 'a non-https social link is refused');
select throws_ok($q$update public.companies set social_links = array['https://a.test','https://b.test','https://c.test','https://d.test','https://e.test','https://f.test'] where id = '10000000-0000-4000-8000-00000000000a'$q$, '23514', null, 'more than five social links are refused');
reset role;
select tests.act_as('cb');
update public.companies set social_links = array['https://evil.example.test'] where id = '10000000-0000-4000-8000-00000000000a';
select is((select count(*)::int from public.company_public where id = '10000000-0000-4000-8000-00000000000a' and social_links @> array['https://www.linkedin.com/company/demo-a-test']), 1, 'CBs attempt to edit As social links changed nothing; the public view shows the links');
select throws_ok($q$select gstin from public.company_public$q$, '42703', null, 'the public company view still has no GSTIN');
select throws_ok($q$select phone from public.company_public$q$, '42703', null, 'the public company view still has no phone');
reset role;
-- ===========================================================================
-- 11d. Professional profile: skills by sector, experience, portfolio, public
--      profile, reorder, caps, private portfolio media
-- ===========================================================================
insert into public.freelancer_skills (freelancer_id, skill_id) values (tests.u('fd'), '30000000-0000-4000-8000-000000000001');

select tests.act_as('fd');
-- sectors per skill
select lives_ok($q$insert into public.freelancer_skill_sectors (freelancer_id, skill_id, industry_id)
  select tests.u('fd'), '30000000-0000-4000-8000-000000000001', id from public.industries where slug = 'design'$q$, 'FD records the sector where a skill is used');
select throws_ok($q$insert into public.freelancer_skill_sectors (freelancer_id, skill_id, industry_id)
  select tests.u('fd'), '30000000-0000-4000-8000-000000000002', id from public.industries where slug = 'design'$q$, '23503', null, 'a sector can only be attached to a skill the freelancer has');
select lives_ok($q$insert into public.freelancer_skill_sectors (freelancer_id, skill_id, industry_id)
  select tests.u('fd'), '30000000-0000-4000-8000-000000000001', id from public.industries where slug <> 'design' order by id limit 4$q$, 'FD adds four more sectors (five in total)');
select throws_ok($q$insert into public.freelancer_skill_sectors (freelancer_id, skill_id, industry_id)
  select tests.u('fd'), '30000000-0000-4000-8000-000000000001', id from public.industries where slug <> 'design' order by id desc limit 1$q$, '23514', 'profile_item_limit', 'a sixth sector for one skill is refused');
select throws_ok($q$insert into public.freelancer_skill_sectors (freelancer_id, skill_id, industry_id)
  select tests.u('fa'), '30000000-0000-4000-8000-000000000001', id from public.industries limit 1$q$, '42501', null, 'FD cannot record sectors for FA');
select lives_ok($q$delete from public.freelancer_skill_sectors where freelancer_id = tests.u('fd') and industry_id <> (select id from public.industries where slug = 'design')$q$, 'FD removes sectors');

-- portfolio items: honesty rules and bounds
reset role;
insert into public.portfolio_items (id, freelancer_id, title, summary, contribution_role, problem_brief, deliverables_text, tools, period_start, public_url, visibility, sort_order) values
  ('61000000-0000-4000-8000-0000000000d1', tests.u('fd'), 'Logo refresh (test)', 'Fictional sample', 'Sole designer', 'A fictional brief', 'A logo set', array['Figma'], date '2025-03-01', 'https://example.test/logo', 'logged_in', 5),
  ('61000000-0000-4000-8000-0000000000d2', tests.u('fd'), 'Confidential bank app (test)', 'Redacted description', 'Visual designer', null, null, '{}', null, null, 'private', 6);
insert into public.portfolio_items (id, freelancer_id, title, summary, contribution_role, outcome, outcome_confirmed, visibility, sort_order) values
  ('61000000-0000-4000-8000-0000000000d3', tests.u('fd'), 'With outcome (test)', 's', 'r', 'Fictional outcome', true, 'logged_in', 7);
update public.portfolio_items set is_redacted = true where id = '61000000-0000-4000-8000-0000000000d2';
insert into public.portfolio_media (id, item_id, freelancer_id, storage_path, mime_type, size_bytes, kind) values
  ('71000000-0000-4000-8000-0000000000d1', '61000000-0000-4000-8000-0000000000d1', tests.u('fd'), tests.u('fd') || '/61000000-0000-4000-8000-0000000000d1/a.png', 'image/png', 100, 'image'),
  ('71000000-0000-4000-8000-0000000000d2', '61000000-0000-4000-8000-0000000000d2', tests.u('fd'), tests.u('fd') || '/61000000-0000-4000-8000-0000000000d2/b.png', 'image/png', 100, 'image');

select tests.act_as('fd');
select lives_ok($q$insert into public.portfolio_items (freelancer_id, title, summary, contribution_role, tools, visibility)
  values (tests.u('fd'), 'Added by the owner (test)', 'Fictional sample', 'Sole designer', array['Figma'], 'private')$q$, 'FD adds a work sample (private by default)');
select throws_ok($q$insert into public.portfolio_items (freelancer_id, title, summary, contribution_role, outcome)
  values (tests.u('fd'), 'Claimed result', 's', 'r', 'Doubled sign-ups')$q$, '23514', null, 'an outcome cannot be stored without the owner confirming they can substantiate it');
select lives_ok($q$insert into public.portfolio_items (freelancer_id, title, summary, contribution_role, outcome, outcome_confirmed)
  values (tests.u('fd'), 'With outcome (test)', 's', 'r', 'Fictional outcome', true)$q$, 'a confirmed outcome is accepted');
select throws_ok($q$insert into public.portfolio_items (freelancer_id, title, summary, contribution_role, public_url) values (tests.u('fd'), 't', 's', 'r', 'http://insecure.example.test')$q$, '23514', null, 'a non-https portfolio URL is refused');
select throws_ok($q$insert into public.portfolio_items (freelancer_id, title, summary, contribution_role) values (tests.u('fa'), 't', 's', 'r')$q$, '42501', null, 'FD cannot create a portfolio item for FA');
select throws_ok($q$update public.portfolio_items set freelancer_id = tests.u('fa') where id = '61000000-0000-4000-8000-0000000000d1'$q$, '42501', null, 'the owner column of an item cannot be changed');
select lives_ok($q$insert into public.portfolio_item_skills (item_id, skill_id) values ('61000000-0000-4000-8000-0000000000d1', '30000000-0000-4000-8000-000000000001')$q$, 'FD tags the sample with a skill');
select lives_ok($q$insert into storage.objects (bucket_id, name, owner) values ('portfolio-private', tests.u('fd') || '/61000000-0000-4000-8000-0000000000d1/a.png', tests.u('fd'))$q$, 'FD uploads to a registered portfolio path');
select lives_ok($q$insert into storage.objects (bucket_id, name, owner) values ('portfolio-private', tests.u('fd') || '/61000000-0000-4000-8000-0000000000d2/b.png', tests.u('fd'))$q$, 'FD uploads the private sample file');
select throws_ok($q$insert into storage.objects (bucket_id, name, owner) values ('portfolio-private', tests.u('fd') || '/61000000-0000-4000-8000-0000000000d1/never.png', tests.u('fd'))$q$, '42501', null, 'an unregistered portfolio path is refused');
select throws_ok($q$insert into public.portfolio_media (item_id, freelancer_id, storage_path, mime_type, size_bytes, kind)
  select '61000000-0000-4000-8000-0000000000d1', tests.u('fd'), tests.u('fd') || '/61000000-0000-4000-8000-0000000000d1/' || g || '.png', 'image/png', 100, 'image'
  from generate_series(1, 6) g$q$, '23514', 'profile_item_limit', 'more than six media files per item are refused');
select throws_ok($q$insert into public.portfolio_media (item_id, freelancer_id, storage_path, mime_type, size_bytes, kind)
  values ('61000000-0000-4000-8000-0000000000d1', tests.u('fd'), tests.u('fd') || '/x/evil.exe', 'application/x-msdownload', 100, 'document')$q$, '23514', null, 'a disallowed media type is refused');
select throws_ok($q$insert into public.portfolio_media (item_id, freelancer_id, storage_path, mime_type, size_bytes, kind)
  values ('61000000-0000-4000-8000-0000000000d1', tests.u('fd'), tests.u('fa') || '/x/steal.png', 'image/png', 100, 'image')$q$, '23514', null, 'a media path outside the owners folder is refused');
reset role;

-- another freelancer cannot read or touch FDs items, sectors, media or files
select tests.act_as('fa');
select is((select count(*)::int from public.portfolio_items where freelancer_id = tests.u('fd')), 0, 'FA cannot read FDs portfolio items');
select is((select count(*)::int from public.portfolio_media where freelancer_id = tests.u('fd')), 0, 'FA cannot read FDs media records');
select is((select count(*)::int from public.freelancer_skill_sectors where freelancer_id = tests.u('fd')), 0, 'FA cannot read FDs skill sectors');
update public.portfolio_items set title = 'HACKED' where freelancer_id = tests.u('fd');
delete from public.portfolio_items where freelancer_id = tests.u('fd');
delete from public.freelancer_skill_sectors where freelancer_id = tests.u('fd');
delete from storage.objects where bucket_id = 'portfolio-private' and name like tests.u('fd') || '/%';
select throws_ok($q$insert into public.portfolio_item_skills (item_id, skill_id) values ('61000000-0000-4000-8000-0000000000d1', '30000000-0000-4000-8000-000000000002')$q$, '42501', null, 'FA cannot tag FDs item');
select throws_ok($q$insert into public.portfolio_media (item_id, freelancer_id, storage_path, mime_type, size_bytes, kind)
  values ('61000000-0000-4000-8000-0000000000d1', tests.u('fa'), tests.u('fa') || '/p/a.png', 'image/png', 100, 'image')$q$, '42501', null, 'FA cannot attach media to FDs item');
select throws_ok($q$select public.reorder_profile_items('portfolio', array['61000000-0000-4000-8000-0000000000d1'::uuid])$q$, '22023', 'invalid_items', 'FA cannot reorder FDs items');
select is(public.public_freelancer_profile(tests.u('fd')), null, 'a freelancer has no access to another freelancers profile view');
reset role;
select is((select count(*)::int from public.portfolio_items where freelancer_id = tests.u('fd') and title = 'HACKED'), 0, 'FA could not edit FDs items');
select is((select count(*)::int from public.portfolio_items where freelancer_id = tests.u('fd')), 5, 'FA could not delete FDs items');
select is((select count(*)::int from public.freelancer_skill_sectors where freelancer_id = tests.u('fd')), 1, 'FA could not delete FDs sectors');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private' and name like tests.u('fd') || '/%'), 2, 'FA could not delete FDs portfolio files');

-- reorder (atomic, own items only)
select tests.act_as('fd');
select lives_ok($q$select public.reorder_profile_items('portfolio', array['61000000-0000-4000-8000-0000000000d3'::uuid, '61000000-0000-4000-8000-0000000000d1', '61000000-0000-4000-8000-0000000000d2'])$q$, 'FD reorders their items');
select is((select sort_order::int from public.portfolio_items where id = '61000000-0000-4000-8000-0000000000d3'), 1, 'the first id gets position 1');
select throws_ok($q$select public.reorder_profile_items('portfolio', array['61000000-0000-4000-8000-0000000000d1'::uuid, '61000000-0000-4000-8000-0000000000d1'])$q$, '22023', null, 'duplicate ids are refused');
select throws_ok($q$select public.reorder_profile_items('portfolio', array['61000000-0000-4000-8000-0000000000d1'::uuid, '61000000-0000-4000-8000-00000000000b'])$q$, '22023', null, 'a foreign id in the list refuses the whole reorder');
select throws_ok($q$select public.reorder_profile_items('nonsense', array['61000000-0000-4000-8000-0000000000d1'::uuid])$q$, '22023', null, 'an unknown kind is refused');
select is((select sort_order::int from public.portfolio_items where id = '61000000-0000-4000-8000-0000000000d1'), 2, 'a refused reorder changed nothing');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.reorder_profile_items('portfolio', array['61000000-0000-4000-8000-0000000000d1'::uuid])$q$, '42501', null, 'a company cannot reorder profile items');
reset role;

-- public profile: hidden until the freelancer chooses to show it
select tests.act_as('ca');
select is(public.public_freelancer_profile(tests.u('fd')), null, 'CA gets nothing while FDs profile is application-only');
select is((select count(*)::int from public.portfolio_items where freelancer_id = tests.u('fd')), 0, 'CA cannot read FDs items directly either');
reset role;
select tests.act_as('fd');
select lives_ok($q$update public.freelancer_profiles set profile_visibility = 'logged_in', summary = 'Fictional about text', availability_note = 'Weekends (test)' where freelancer_id = tests.u('fd')$q$, 'FD chooses to show the profile to companies');
select lives_ok($q$update public.experience_entries set visibility = 'logged_in' where freelancer_id = tests.u('fd')$q$, 'FD shows an experience entry');
select lives_ok($q$update public.portfolio_items set archived_at = now() where id = '61000000-0000-4000-8000-0000000000d3'$q$, 'FD archives a sample');
select is((select public.public_freelancer_profile(tests.u('fd')) ->> 'preview'), 'true', 'the owner sees the view as a preview');
reset role;

select tests.act_as('ca');
select isnt(public.public_freelancer_profile(tests.u('fd')), null, 'CA now sees the public profile');
select is(jsonb_array_length(public.public_freelancer_profile(tests.u('fd')) -> 'portfolio'), 1, 'only the visible, non-archived sample is listed (private and archived items are not)');
select is(public.public_freelancer_profile(tests.u('fd')) #>> '{portfolio,0,title}', 'Logo refresh (test)', 'the listed sample is the logged-in one');
select is(jsonb_array_length(public.public_freelancer_profile(tests.u('fd')) -> 'experience'), 1, 'the shown experience entry is listed');
select is(public.public_freelancer_profile(tests.u('fd')) #>> '{skills,0,name}', 'Figma (test)', 'only active catalogue skills are listed (pending suggestions are not)');
select is((public.public_freelancer_profile(tests.u('fd')) #> '{skills,0,sectors}')::text, '["Design"]', 'the skill lists the sector where it is used');
select is(public.public_freelancer_profile(tests.u('fd')) ->> 'source_label', 'Freelancer supplied', 'the view is labelled freelancer supplied');
select is(public.public_freelancer_profile(tests.u('fd')) #>> '{portfolio,0,media,0,ref}', tests.u('fd') || '/61000000-0000-4000-8000-0000000000d1/a.png', 'the media reference is returned because Storage would allow the read');
select ok(public.public_freelancer_profile(tests.u('fd'))::text !~* '(\+9100|fd@example|current_cv|cv-d|age_years|verification|"pan|pan_|_state|gstin)', 'the public profile contains no phone, email, age, CV reference or verification data');
select is((select count(*)::int from public.freelancer_private where freelancer_id = tests.u('fd')), 0, 'CA still cannot read FDs private row');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private' and name like '%/a.png' and name like tests.u('fd') || '/%'), 1, 'CA can read the logged-in sample file');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private' and name like '%/b.png' and name like tests.u('fd') || '/%'), 0, 'CA cannot read the private sample file');
reset role;

-- visibility can be pulled back at any time
select tests.act_as('fd');
update public.portfolio_items set visibility = 'private' where id = '61000000-0000-4000-8000-0000000000d1';
reset role;
select tests.act_as('cb');
select is(jsonb_array_length(public.public_freelancer_profile(tests.u('fd')) -> 'portfolio'), 0, 'making a sample private removes it from the public profile');
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio-private' and name like tests.u('fd') || '/%'), 0, 'and its file is no longer readable by companies');
reset role;

-- delete: owner removes the file and the item (media rows cascade)
select tests.act_as('fd');
select lives_ok($q$delete from storage.objects where bucket_id = 'portfolio-private' and name = tests.u('fd') || '/61000000-0000-4000-8000-0000000000d2/b.png'$q$, 'FD deletes their own portfolio file');
select lives_ok($q$delete from public.portfolio_items where id = '61000000-0000-4000-8000-0000000000d2'$q$, 'FD deletes an item');
reset role;
select is((select count(*)::int from storage.objects where name = tests.u('fd') || '/61000000-0000-4000-8000-0000000000d2/b.png'), 0, 'the file is gone');
select is((select count(*)::int from public.portfolio_media where item_id = '61000000-0000-4000-8000-0000000000d2'), 0, 'media records cascade with the item');
select is((select count(*)::int from public.portfolio_items where freelancer_id = tests.u('fd')), 4, 'other items are untouched');

-- 11e. A candidate who never applied to a company's jobs is not reachable through any applicant path
select tests.act_as('ca');
select is((select count(*)::int from public.applications where freelancer_id = tests.u('fd')), 0, 'CA sees no application from FD (FD never applied)');
select is((public.list_job_applicants('20000000-0000-4000-8000-000000000001') ->> 'total')::int, 3, 'FD is not in any applicant list of CAs job');
select is(public.list_job_applicants('20000000-0000-4000-8000-000000000001')::text ~ 'Freelancer D', false, 'FDs name does not appear in the applicant list');
select throws_ok($q$select public.get_applicant_detail(tests.u('fd'))$q$, 'P0002', 'not_found', 'an id of a freelancer who never applied opens nothing');
select is((select count(*)::int from public.cv_versions where freelancer_id = tests.u('fd')), 0, 'and their CV record is unreachable');
reset role;
-- ===========================================================================
-- 13. Company job management: create/edit/close, drafts, validation, locks, revisions
-- ===========================================================================
update public.app_settings set value = 'false' where key = 'allow_demo_verification';
update public.app_settings set value = '"development"' where key = 'environment';
update public.app_settings set value = 'true' where key = 'allow_demo_verification';
create function tests.job_data(p_title text, p_extra jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object(
    'title', p_title,
    'description', 'Design a simple logo and a small brand sheet for a fictional shop. Work is done remotely over two weeks.',
    'deliverables', 'Logo files and a one-page brand sheet',
    'industry_id', (select id from public.industries where slug = 'design'),
    'role_id', (select r.id from public.job_roles r join public.industries i on i.id = r.industry_id where i.slug = 'design' and r.slug = 'ui_ux_designer'),
    'experience_level', 'fresher', 'job_type', 'one_time_project', 'pay_type', 'per_project', 'pay_structure', 'range',
    'pay_min_paise', 500000, 'pay_max_paise', 900000, 'is_remote', true, 'city', null,
    'deadline_at', (now() + interval '30 days')::text) || p_extra
$$;

grant execute on function tests.job_data(text, jsonb) to public;

-- Company A creates a draft, retries the same request, and completes it
select tests.act_as('ca');
select lives_ok($q$select set_config('t.jm1', public.save_job_draft(null, jsonb_build_object('title', 'Logo for a shop (test)'), null, null, '99999999-0000-4000-8000-000000000001')::text, true)$q$, 'CA creates a draft with only a title');
select is(public.save_job_draft(null, jsonb_build_object('title', 'Logo for a shop (test)'), null, null, '99999999-0000-4000-8000-000000000001'), current_setting('t.jm1')::uuid, 'a retried create (same request id) returns the same draft');
select is((select count(*)::int from public.jobs where client_request_id = '99999999-0000-4000-8000-000000000001'), 1, 'and creates no duplicate');
select is(public.get_my_job(current_setting('t.jm1')::uuid) #>> '{job,state}', 'draft', 'a new job is a draft');
select ok(jsonb_array_length(public.get_my_job(current_setting('t.jm1')::uuid) -> 'issues') >= 8, 'an empty draft lists what is missing before publish');
select ok(public.get_my_job(current_setting('t.jm1')::uuid) -> 'issues' @> '[{"field":"skills"}]'::jsonb, 'the issue list includes the skills');
select throws_ok(format($q$select public.save_job_draft(%L, tests.job_data('Logo for a shop (test)', '{"is_remote":true,"city":"Pune"}'))$q$, current_setting('t.jm1')), '23514', 'remote_city_conflict', 'a remote job that also names a city is a conflict');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('pay_min_paise', -5))$q$, current_setting('t.jm1')), '23514', null, 'a negative pay is refused');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('pay_structure', 'range', 'pay_min_paise', 900000, 'pay_max_paise', 500000))$q$, current_setting('t.jm1')), '23514', null, 'a range whose max is below its min is refused');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('industry_id', (select id from public.industries where slug = 'design'), 'role_id', (select r.id from public.job_roles r join public.industries i on i.id = r.industry_id where i.slug <> 'design' limit 1)))$q$, current_setting('t.jm1')), '23503', null, 'a role from another industry is refused');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('job_type', 'forever'))$q$, current_setting('t.jm1')), '22P02', null, 'an unknown job type is refused');
select throws_ok(format($q$select public.save_job_draft(%L, '{}', array['30000000-0000-4000-8000-000000000003'::uuid])$q$, current_setting('t.jm1')), '23514', 'active skills', 'an unreviewed (pending) skill cannot be attached to a job');
select throws_ok(format($q$select public.save_job_draft(%L, '{}', array['30000000-0000-4000-8000-000000000001'::uuid], array['30000000-0000-4000-8000-000000000001'::uuid])$q$, current_setting('t.jm1')), '22023', 'skill_conflict', 'a skill cannot be both required and preferred');
select throws_ok(format($q$select public.save_job_draft(%L, '{}', array[gen_random_uuid()])$q$, current_setting('t.jm1')), '23514', 'active skills', 'an invented skill id is refused (controlled list only)');
select lives_ok(format($q$select public.save_job_draft(%L, tests.job_data('Logo for a shop (test)'), array['30000000-0000-4000-8000-000000000001'::uuid], array['30000000-0000-4000-8000-000000000002'::uuid])$q$, current_setting('t.jm1')), 'CA completes the draft with controlled skills');
select is(public.get_my_job(current_setting('t.jm1')::uuid) -> 'issues', '[]'::jsonb, 'a complete draft has no issues');
select is(jsonb_array_length(public.get_my_job(current_setting('t.jm1')::uuid) -> 'skills'), 2, 'the draft carries its required and preferred skills');
select is((select count(*)::int from public.job_feed where id = current_setting('t.jm1')::uuid), 0, 'a draft is not in the public feed');
select is(public.get_my_job(current_setting('t.jm1')::uuid) ->> 'can_publish', 'true', 'the verification policy is satisfied for company A in this environment');
reset role;

-- another incomplete draft for the deadline-in-the-past check
select tests.act_as('ca');
select lives_ok($q$select set_config('t.jm_past', public.save_job_draft(null, tests.job_data('Past deadline job (test)', jsonb_build_object('deadline_at', (now() - interval '1 day')::text)), array['30000000-0000-4000-8000-000000000001'::uuid])::text, true)$q$, 'a draft may hold a past deadline while editing');
select ok(public.get_my_job(current_setting('t.jm_past')::uuid) -> 'issues' @> '[{"field":"deadline_at"}]'::jsonb, 'the issue list flags the past deadline');
select throws_ok($q$select public.publish_job(current_setting('t.jm_past')::uuid)$q$, '23514', 'job_incomplete', 'publishing with a past deadline is refused');
reset role;

-- Company B and a freelancer cannot see or change company A's job
select tests.act_as('cb');
select throws_ok($q$select public.get_my_job(current_setting('t.jm1')::uuid)$q$, 'P0002', 'not_found', 'CB cannot read CAs job through the management function');
select throws_ok($q$select public.save_job_draft(current_setting('t.jm1')::uuid, jsonb_build_object('title', 'Hijacked title (test)'))$q$, 'P0002', 'not_found', 'CB cannot edit CAs draft');
select throws_ok($q$select public.publish_job(current_setting('t.jm1')::uuid)$q$, 'P0002', 'not_found', 'CB cannot publish CAs draft');
select throws_ok($q$select public.revise_job_scope(current_setting('t.jm1')::uuid, '{"deliverables":"Something else entirely"}', 'because I said so')$q$, 'P0002', 'not_found', 'CB cannot revise CAs job');
update public.jobs set title = 'Hijacked directly (test)' where id = current_setting('t.jm1')::uuid;
delete from public.jobs where id = current_setting('t.jm1')::uuid;
select is((select count(*)::int from public.jobs where id = current_setting('t.jm1')::uuid), 0, 'CB cannot even see CAs draft');
select is((public.list_my_jobs() ->> 'total')::int, (select count(*)::int from public.jobs where company_id = '10000000-0000-4000-8000-00000000000b' and archived_at is null), 'CBs list contains only CBs own jobs');
reset role;
select is((select title from public.jobs where id = current_setting('t.jm1')::uuid), 'Logo for a shop (test)', 'CAs draft is unchanged after CBs attempts');
select tests.act_as('fa');
select throws_ok($q$select public.save_job_draft(null, jsonb_build_object('title', 'Freelancer job (test)'))$q$, '42501', 'only_companies_can_post', 'a freelancer cannot create a job');
select throws_ok($q$select public.list_my_jobs()$q$, 'P0002', 'not_found', 'a freelancer has no post list');
select throws_ok($q$select public.get_my_job(current_setting('t.jm1')::uuid)$q$, 'P0002', 'not_found', 'a freelancer cannot use the management read');
reset role;

-- An unverified company cannot publish in production (and its management read says so)
select tests.act_as('cu');
select lives_ok($q$select set_config('t.ju1', public.save_job_draft(null, tests.job_data('Unverified company job (test)'), array['30000000-0000-4000-8000-000000000001'::uuid])::text, true)$q$, 'an unverified company can still save a complete draft');
reset role;
update public.app_settings set value = 'false' where key = 'allow_demo_verification';
update public.app_settings set value = '"production"' where key = 'environment';
select tests.act_as('cu');
select is(public.get_my_job(current_setting('t.ju1')::uuid) ->> 'can_publish', 'false', 'the management read reports that publishing is not allowed');
select throws_ok($q$select public.publish_job(current_setting('t.ju1')::uuid)$q$, '42501', 'company_not_verified', 'an unverified company cannot publish in production');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.publish_job(current_setting('t.jm1')::uuid)$q$, '42501', 'company_not_verified', 'a demo-verified company cannot publish in production either');
reset role;
update public.app_settings set value = '"development"' where key = 'environment';
update public.app_settings set value = 'true' where key = 'allow_demo_verification';

-- Company A publishes; the card in the feed matches the saved record
select tests.act_as('ca');
select lives_ok($q$select public.publish_job(current_setting('t.jm1')::uuid)$q$, 'CA publishes after explicit confirmation (verification policy met)');
select throws_ok($q$select public.publish_job(current_setting('t.jm1')::uuid)$q$, '23514', 'invalid_state', 'publishing twice is refused');
select ok((select f.title = j.title and f.description = j.description and f.pay_min_paise = j.pay_min_paise and f.pay_max_paise = j.pay_max_paise
                  and f.pay_type = j.pay_type and f.pay_structure = j.pay_structure and f.job_type = j.job_type and f.experience_level = j.experience_level
                  and f.industry_id = j.industry_id and f.role_id = j.role_id and f.is_remote = j.is_remote and f.city is not distinct from j.city
                  and f.deadline_at = j.deadline_at and f.currency = 'INR'
           from public.job_feed f join public.jobs j on j.id = f.id where f.id = current_setting('t.jm1')::uuid), 'the job card in the feed matches the saved record field by field');
select is(public.get_my_job(current_setting('t.jm1')::uuid) ->> 'accepting_applications', 'true', 'an open job before its deadline accepts applications');
select is((select (i ->> 'application_count')::int from jsonb_array_elements(public.list_my_jobs('open') -> 'items') i where i ->> 'id' = current_setting('t.jm1')), 0, 'the list shows a real application count (none yet)');
reset role;

-- Applicants, then locked terms and recorded revisions
select tests.act_as('fc');
select lives_ok($q$select public.apply_to_job(current_setting('t.jm1')::uuid, 'Interested')$q$, 'FC applies to the new job');
reset role;
select tests.act_as('ca');
select is((select (i ->> 'application_count')::int from jsonb_array_elements(public.list_my_jobs('open') -> 'items') i where i ->> 'id' = current_setting('t.jm1')), 1, 'the application count is real');
select is(public.get_my_job(current_setting('t.jm1')::uuid) ->> 'terms_locked', 'true', 'terms are locked once someone applied');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('title', 'A better title (test)'))$q$, current_setting('t.jm1')), '42501', 'locked', 'the title cannot be rewritten after applicants exist');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('pay_min_paise', 100000))$q$, current_setting('t.jm1')), '42501', 'locked', 'the pay cannot be rewritten after applicants exist');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('city', 'Pune', 'is_remote', false))$q$, current_setting('t.jm1')), '42501', 'locked', 'the location cannot be rewritten after applicants exist');
select throws_ok(format($q$select public.save_job_draft(%L, '{}', array['30000000-0000-4000-8000-000000000002'::uuid])$q$, current_setting('t.jm1')), '42501', 'locked', 'the required skills cannot be swapped after applicants exist');
select throws_ok(format($q$update public.jobs set deliverables = 'Silently changed deliverables' where id = %L$q$, current_setting('t.jm1')), '42501', 'recorded as a revision', 'scope cannot be changed silently by a direct update');
select throws_ok(format($q$update public.jobs set tools = array['Photoshop'] where id = %L$q$, current_setting('t.jm1')), '42501', 'recorded as a revision', 'nor the tools');
select lives_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('openings', 2))$q$, current_setting('t.jm1')), 'non-term fields such as openings can still change');
select throws_ok(format($q$select public.revise_job_scope(%L, '{"deliverables":"Logo files, a brand sheet and social icons"}', '')$q$, current_setting('t.jm1')), '22023', 'reason_required', 'a revision needs a reason');
select throws_ok(format($q$select public.revise_job_scope(%L, '{"title":"New title here"}', 'Title change attempt')$q$, current_setting('t.jm1')), '22023', 'field_not_revisable', 'core terms cannot be revised');
select throws_ok(format($q$select public.revise_job_scope(%L, '{"deliverables":"Logo files and a one-page brand sheet"}', 'Nothing really changes')$q$, current_setting('t.jm1')), '22023', 'no_changes', 'a revision must change something');
select throws_ok(format($q$select public.revise_job_scope(%L, jsonb_build_object('deadline_at', (now() + interval '5 days')::text), 'Shortening the deadline')$q$, current_setting('t.jm1')), '23514', 'deadline_cannot_be_shortened', 'the deadline cannot be shortened after applicants exist');
select is(public.revise_job_scope(current_setting('t.jm1')::uuid, '{"deliverables":"Logo files, a brand sheet and social icons","tools":["Figma"]}', 'Added social icons to the scope'), 1, 'CA records revision 1');
select is(public.revise_job_scope(current_setting('t.jm1')::uuid, jsonb_build_object('deadline_at', (now() + interval '40 days')::text), 'Extended the deadline by ten days'), 2, 'extending the deadline is a recorded revision 2');
select is((select deliverables from public.jobs where id = current_setting('t.jm1')::uuid), 'Logo files, a brand sheet and social icons', 'the revised scope is saved');
select is((select changes #>> '{deliverables,from}' from public.job_scope_revisions where job_id = current_setting('t.jm1')::uuid and revision_no = 1), 'Logo files and a one-page brand sheet', 'the revision keeps the previous wording');
select is((select count(*)::int from public.job_scope_revisions where job_id = current_setting('t.jm1')::uuid), 2, 'CA sees both revisions');
select is(jsonb_array_length(public.get_my_job(current_setting('t.jm1')::uuid) -> 'revisions'), 2, 'the management read lists the revisions');
select throws_ok($q$update public.job_scope_revisions set reason = 'edited later'$q$, '42501', null, 'revisions cannot be edited by the company');
reset role;
select throws_ok($q$update public.job_scope_revisions set reason = 'edited by server'$q$, '42501', 'append-only', 'revisions are append-only even for server sessions');
select tests.act_as('fc');
select is((select count(*)::int from public.job_scope_revisions where job_id = current_setting('t.jm1')::uuid), 2, 'the applicant can read the revisions of the job they applied to');
select is((select count(*)::int from public.notifications where type::text = 'job_scope_changed'), 2, 'the applicant was told about each revision');
reset role;
select tests.act_as('fd');
select is((select count(*)::int from public.job_scope_revisions), 0, 'a freelancer who did not apply cannot read revisions');
reset role;
select tests.act_as('cb');
select is((select count(*)::int from public.job_scope_revisions), 0, 'another company cannot read revisions');
reset role;

-- Close: existing applications stay accessible, new ones are refused
select tests.act_as('ca');
select lives_ok($q$select public.close_job(current_setting('t.jm1')::uuid)$q$, 'CA closes its own job');
select throws_ok($q$select public.close_job(current_setting('t.jm1')::uuid)$q$, '23514', 'invalid_state', 'closing twice is refused');
select throws_ok(format($q$select public.save_job_draft(%L, jsonb_build_object('openings', 3))$q$, current_setting('t.jm1')), '23514', 'invalid_state', 'a closed job cannot be edited');
select throws_ok(format($q$select public.revise_job_scope(%L, '{"duration_text":"Three weeks"}', 'Late change attempt')$q$, current_setting('t.jm1')), '23514', 'invalid_state', 'a closed job cannot be revised');
select is((public.list_job_applicants(current_setting('t.jm1')::uuid) ->> 'total')::int, 1, 'existing applications stay accessible after the job closes');
select isnt(public.get_applicant_detail((select id from public.applications where job_id = current_setting('t.jm1')::uuid)), null, 'and so does the applicant detail');
select is(public.get_my_job(current_setting('t.jm1')::uuid) ->> 'accepting_applications', 'false', 'a closed job does not accept applications');
select ok(exists (select 1 from jsonb_array_elements(public.list_my_jobs('closed') -> 'items') i where i ->> 'id' = current_setting('t.jm1')) and (public.list_my_jobs('closed') ->> 'total')::int = (select count(*)::int from public.jobs where company_id = '10000000-0000-4000-8000-00000000000a' and state = 'closed' and archived_at is null), 'the closed tab lists it (and only closed jobs)');
reset role;
select tests.act_as('fa');
select throws_ok($q$select public.apply_to_job(current_setting('t.jm1')::uuid)$q$, '23514', 'job_not_open', 'a closed job rejects new applications');
reset role;

-- Expired and filled jobs also reject applications
select tests.act_as('ca');
select lives_ok($q$select set_config('t.jm_exp', public.save_job_draft(null, tests.job_data('Soon to expire job (test)'), array['30000000-0000-4000-8000-000000000001'::uuid])::text, true)$q$, 'CA drafts a job that will expire');
select lives_ok($q$select public.publish_job(current_setting('t.jm_exp')::uuid)$q$, 'and publishes it');
select lives_ok($q$select set_config('t.jm_fill', public.save_job_draft(null, tests.job_data('One opening job (test)'), array['30000000-0000-4000-8000-000000000001'::uuid])::text, true)$q$, 'CA drafts a one-opening job');
select lives_ok($q$select public.publish_job(current_setting('t.jm_fill')::uuid)$q$, 'and publishes it');
reset role;
update public.jobs set deadline_at = now() - interval '1 hour' where id = current_setting('t.jm_exp')::uuid; -- server-side clock jump
select tests.act_as('fa');
select throws_ok($q$select public.apply_to_job(current_setting('t.jm_exp')::uuid)$q$, '23514', 'job_not_open', 'an expired job rejects new applications');
select lives_ok($q$select public.apply_to_job(current_setting('t.jm_fill')::uuid)$q$, 'FA applies to the one-opening job');
reset role;
select tests.act_as('ca');
select is((select (i ->> 'accepting_applications')::boolean from jsonb_array_elements(public.list_my_jobs('open') -> 'items') i where i ->> 'id' = current_setting('t.jm_exp')), false, 'the list marks the expired job as not accepting applications');
select lives_ok($q$select public.hire_applicant((select id from public.applications where job_id = current_setting('t.jm_fill')::uuid))$q$, 'CA hires the applicant (the job becomes filled)');
select ok(exists (select 1 from jsonb_array_elements(public.list_my_jobs('filled') -> 'items') i where i ->> 'id' = current_setting('t.jm_fill') and i ->> 'state' = 'filled'), 'the filled tab lists it');
select is((public.list_my_jobs() -> 'counts' ->> 'filled')::int, (select count(*)::int from public.jobs where company_id = '10000000-0000-4000-8000-00000000000a' and state = 'filled' and archived_at is null), 'the counts match the stored states');
reset role;
select tests.act_as('fd');
select throws_ok($q$select public.apply_to_job(current_setting('t.jm_fill')::uuid)$q$, '23514', 'job_not_open', 'a filled job rejects new applications');
reset role;

-- Drafts can be deleted by their owner only
select tests.act_as('cb');
select lives_ok($q$select set_config('t.jb_draft', public.save_job_draft(null, jsonb_build_object('title', 'Beta draft to delete (test)'))::text, true)$q$, 'CB saves a draft');
reset role;
select tests.act_as('ca');
delete from public.jobs where id = current_setting('t.jb_draft')::uuid;
reset role;
select is((select count(*)::int from public.jobs where id = current_setting('t.jb_draft')::uuid), 1, 'CA cannot delete CBs draft');
select tests.act_as('cb');
delete from public.jobs where id = current_setting('t.jb_draft')::uuid;
reset role;
select is((select count(*)::int from public.jobs where id = current_setting('t.jb_draft')::uuid), 0, 'CB deletes its own draft');
select ok(not has_function_privilege('anon', 'public.save_job_draft(uuid,jsonb,uuid[],uuid[],uuid)', 'EXECUTE') and not has_function_privilege('anon', 'public.get_my_job(uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.list_my_jobs(public.job_state,int,int)', 'EXECUTE') and not has_function_privilege('anon', 'public.revise_job_scope(uuid,jsonb,text)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.job_publish_issues(uuid)', 'EXECUTE'), 'anon cannot call the job functions and the issue helper is internal');

-- ===========================================================================
-- 14. Freelancer job discovery: search_open_jobs / get_job_detail / saved filters
-- ===========================================================================
create function tests.mk_job(p_title text, p_company uuid, p_ind text, p_role_idx int, p_level text, p_type text, p_pay_type text, p_struct text,
                             p_min bigint, p_max bigint, p_city text, p_remote boolean, p_posted interval, p_skills uuid[], p_state text default 'open')
returns uuid language plpgsql as $$
declare v_id uuid; v_ind smallint;
begin
  select id into v_ind from public.industries where slug = p_ind;
  insert into public.jobs (company_id, title, description, deliverables, industry_id, role_id, experience_level, job_type, pay_type, pay_structure,
                           pay_min_paise, pay_max_paise, city, is_remote, deadline_at, state, published_at)
  values (p_company, p_title, 'Fictional discovery test job with a description that is comfortably longer than fifty characters.', 'Some fictional deliverables',
          v_ind, (select r.id from public.job_roles r where r.industry_id = v_ind order by r.slug offset p_role_idx limit 1),
          p_level::public.experience_level, p_type::public.job_type, p_pay_type::public.pay_type, p_struct::public.pay_structure, p_min, p_max, p_city, p_remote,
          now() + interval '20 days', p_state::public.job_state, case when p_state = 'draft' then null else now() - p_posted end)
  returning id into v_id;
  insert into public.job_skills (job_id, skill_id, requirement) select v_id, s, 'required' from unnest(p_skills) s;
  return v_id;
end $$;
create function tests.titles(r jsonb) returns text[] language sql stable as $$
  select coalesce(array_agg(i ->> 'title' order by i ->> 'title'), '{}') from jsonb_array_elements($1 -> 'items') i where i ->> 'title' like 'DISC %'
$$;
create function tests.titles_in_order(r jsonb) returns text[] language sql stable as $$
  select coalesce(array_agg(i ->> 'title' order by o), '{}') from jsonb_array_elements($1 -> 'items') with ordinality as t(i, o) where i ->> 'title' like 'DISC %'
$$;
grant execute on function tests.mk_job(text, uuid, text, int, text, text, text, text, bigint, bigint, text, boolean, interval, uuid[], text) to public;
grant execute on function tests.titles(jsonb) to public;
grant execute on function tests.titles_in_order(jsonb) to public;

update public.app_settings set value = 'false' where key = 'allow_demo_verification';
update public.app_settings set value = '"development"' where key = 'environment';
update public.app_settings set value = 'true' where key = 'allow_demo_verification';
select set_config('t.d1', tests.mk_job('DISC Logo designer', '10000000-0000-4000-8000-00000000000a', 'design', 0, 'fresher', 'one_time_project', 'per_project', 'range', 500000, 900000, 'Mumbai', false, interval '0', array['30000000-0000-4000-8000-000000000001'::uuid, '30000000-0000-4000-8000-000000000002']::uuid[])::text, false);
select set_config('t.d8', tests.mk_job('DISC Mid project', '10000000-0000-4000-8000-00000000000a', 'design', 1, 'fresher', 'one_time_project', 'per_project', 'fixed', 700000, null, 'Delhi', false, interval '1 hour', array['30000000-0000-4000-8000-000000000001'::uuid])::text, false);
select set_config('t.d2', tests.mk_job('DISC Remote copywriter', '10000000-0000-4000-8000-00000000000b', 'it', 0, 'years_1_3', 'part_time', 'per_hour', 'fixed', 50000, null, null, true, interval '10 days', array['30000000-0000-4000-8000-000000000002'::uuid])::text, false);
select set_config('t.d3', tests.mk_job('DISC Senior developer', '10000000-0000-4000-8000-00000000000a', 'it', 1, 'years_3_plus', 'full_time', 'per_month', 'range', 6000000, 9000000, 'Pune', false, interval '40 days', array['30000000-0000-4000-8000-000000000001'::uuid])::text, false);
select set_config('t.d4', tests.mk_job('DISC Expired job', '10000000-0000-4000-8000-00000000000a', 'design', 0, 'fresher', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Mumbai', false, interval '3 days', array['30000000-0000-4000-8000-000000000001'::uuid])::text, false);
update public.jobs set deadline_at = now() - interval '1 hour' where id = current_setting('t.d4')::uuid;
select set_config('t.d5', tests.mk_job('DISC Closed job', '10000000-0000-4000-8000-00000000000a', 'design', 0, 'fresher', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Mumbai', false, interval '3 days', array['30000000-0000-4000-8000-000000000001'::uuid])::text, false);
update public.jobs set state = 'closed', closed_at = now() where id = current_setting('t.d5')::uuid;
select set_config('t.d6', tests.mk_job('DISC Draft job', '10000000-0000-4000-8000-00000000000a', 'design', 0, 'fresher', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Mumbai', false, interval '0', array['30000000-0000-4000-8000-000000000001'::uuid], 'draft')::text, false);

select tests.act_as('fa');
-- visibility: only open, unexpired jobs
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Remote copywriter', 'DISC Senior developer'], 'only open, unexpired jobs are listed (not draft, closed or expired)');
select is((public.search_open_jobs(p_query => 'DISC', p_limit => 50) ->> 'total')::int, 4, 'the visible count matches the query');
select is(tests.titles_in_order(public.search_open_jobs(p_query => 'DISC', p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Remote copywriter', 'DISC Senior developer'], 'newest first');
select is(public.search_open_jobs(p_query => 'DISC Logo', p_limit => 50) #>> '{items,0,company_badge}', 'demo_only', 'the company verification state is honest (demo is not verified)');
select is(public.search_open_jobs(p_query => 'DISC Logo', p_limit => 50) #>> '{items,0,company_name}', 'Demo Company A (test)', 'the card carries the company name');
select is(jsonb_array_length(public.search_open_jobs(p_query => 'DISC Logo', p_limit => 50) #> '{items,0,skills}'), 2, 'the card carries its key skills');
-- search: title, keyword, skill, company, special characters
select is(tests.titles(public.search_open_jobs(p_query => 'copywriter', p_limit => 50)), array['DISC Remote copywriter'], 'search by title word');
select is(tests.titles(public.search_open_jobs(p_query => 'Figma', p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Senior developer'], 'search by skill name');
select is(tests.titles(public.search_open_jobs(p_query => 'Demo Company B', p_limit => 50)), array['DISC Remote copywriter'], 'search by company name');
select is(tests.titles(public.search_open_jobs(p_query => '%_', p_limit => 50)), '{}'::text[], 'LIKE wildcards in the query are treated as plain text');
-- 14b. broadened search (migration 20261201100000): every word partly matches some field; case and spaces ignored
select is(tests.titles(public.search_open_jobs(p_query => 'DISC designer logo', p_limit => 50)), array['DISC Logo designer'], 'words in any order (not one exact phrase)');
select is(tests.titles(public.search_open_jobs(p_query => '  disc   REMOTE  ', p_limit => 50)), array['DISC Remote copywriter'], 'remote status is searchable; case and extra spaces are ignored');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC part-time', p_limit => 50)), array['DISC Remote copywriter'], 'job type is searchable (part-time)');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC full time', p_limit => 50)), array['DISC Senior developer'], 'job type is searchable (full time, two words)');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC Pune', p_limit => 50)), array['DISC Senior developer'], 'location is searchable');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC on-site', p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Senior developer'], 'on-site jobs are searchable');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC ' || (select name from public.industries where slug = 'design'), p_limit => 50)), array['DISC Logo designer', 'DISC Mid project'], 'industry (category) name is searchable');
select is(tests.titles(public.search_open_jobs(p_query => 'copywri', p_limit => 50)), array['DISC Logo designer', 'DISC Remote copywriter'], 'partial words match (title word or required skill "Copywriting")');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC Senio', p_limit => 50)), array['DISC Senior developer'], 'partial title word');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC zzznomatch', p_limit => 50)), '{}'::text[], 'every word must match: an unknown word gives no results');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC remote', p_industry_ids => array[(select id::int from public.industries where slug = 'design')], p_limit => 50)), '{}'::text[], 'search and filters combine (AND), they do not override each other');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC %', p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Remote copywriter', 'DISC Senior developer'], 'a lone wildcard character does not widen the search beyond the other words');
-- single filters
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_industry_ids => array[(select id::int from public.industries where slug = 'design')], p_limit => 50)), array['DISC Logo designer', 'DISC Mid project'], 'industry filter');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_industry_ids => array[(select id::int from public.industries where slug = 'design'), (select id::int from public.industries where slug = 'it')], p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Remote copywriter', 'DISC Senior developer'], 'industry is multi-select');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_role_ids => array[(select role_id::int from public.jobs where id = current_setting('t.d3')::uuid)], p_limit => 50)), array['DISC Senior developer'], 'role filter');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_pay_type => 'per_project', p_limit => 50)), array['DISC Logo designer', 'DISC Mid project'], 'pay type filter');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_pay_type => 'per_project', p_pay_min_paise => 800000, p_limit => 50)), array['DISC Logo designer'], 'minimum pay (within one pay type)');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_pay_type => 'per_project', p_pay_min_paise => 950000, p_limit => 50)), '{}'::text[], 'minimum above every job matches nothing');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_pay_type => 'per_project', p_pay_max_paise => 600000, p_limit => 50)), array['DISC Logo designer'], 'maximum pay keeps ranges that start at or below it');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_pay_type => 'per_month', p_pay_min_paise => 100, p_limit => 50)), array['DISC Senior developer'], 'unlike pay types are never compared: a per-month filter ignores per-project amounts');
select throws_ok($q$select public.search_open_jobs(p_pay_min_paise => 100000)$q$, '22023', 'pay_type_required', 'a pay amount without a pay type is refused');
select throws_ok($q$select public.search_open_jobs(p_pay_type => 'per_project', p_pay_min_paise => 900000, p_pay_max_paise => 100000)$q$, '22023', 'invalid_pay_range', 'a pay range with min above max is refused');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_city => 'mum', p_limit => 50)), array['DISC Logo designer'], 'city search (partial, case-insensitive)');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_city => 'PUNE', p_limit => 50)), array['DISC Senior developer'], 'city search ignores case');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_remote_only => true, p_limit => 50)), array['DISC Remote copywriter'], 'remote only');
select throws_ok($q$select public.search_open_jobs(p_city => 'Pune', p_remote_only => true)$q$, '22023', 'city_and_remote_conflict', 'city and remote-only cannot be combined');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_job_types => array['full_time']::public.job_type[], p_limit => 50)), array['DISC Senior developer'], 'job type filter');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_levels => array['fresher', 'years_1_3']::public.experience_level[], p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Remote copywriter'], 'experience filter is multi-select');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_posted_within_days => 1, p_limit => 50)), array['DISC Logo designer', 'DISC Mid project'], 'posted today');
select is(tests.titles(public.search_open_jobs(p_query => 'DISC', p_posted_within_days => 30, p_limit => 50)), array['DISC Logo designer', 'DISC Mid project', 'DISC Remote copywriter'], 'posted in the last 30 days');
select throws_ok($q$select public.search_open_jobs(p_posted_within_days => 3)$q$, '22023', 'invalid_posted_within', 'only today / 7 / 30 days are accepted');
-- combined filters, then one change makes them stop matching
select is(tests.titles(public.search_open_jobs(p_query => 'logo', p_industry_ids => array[(select id::int from public.industries where slug = 'design')], p_levels => array['fresher']::public.experience_level[],
  p_job_types => array['one_time_project']::public.job_type[], p_pay_type => 'per_project', p_pay_min_paise => 500000, p_pay_max_paise => 950000, p_posted_within_days => 7, p_limit => 50)), array['DISC Logo designer'], 'combined filters work together');
select is(tests.titles(public.search_open_jobs(p_query => 'logo', p_industry_ids => array[(select id::int from public.industries where slug = 'it')], p_levels => array['fresher']::public.experience_level[],
  p_job_types => array['one_time_project']::public.job_type[], p_pay_type => 'per_project', p_pay_min_paise => 500000, p_pay_max_paise => 950000, p_posted_within_days => 7, p_limit => 50)), '{}'::text[], 'changing one of the combined filters changes the result (and the count)');
select is((public.search_open_jobs(p_query => 'logo', p_industry_ids => array[(select id::int from public.industries where slug = 'it')], p_limit => 50) ->> 'total')::int, 0, 'the count follows the filters');
-- sort
select is(public.search_open_jobs(p_query => 'DISC', p_pay_type => 'per_project', p_sort => 'highest_pay', p_limit => 50) #>> '{items,0,title}', 'DISC Logo designer', 'highest pay first within one pay type');
select is(public.search_open_jobs(p_query => 'DISC', p_pay_type => 'per_project', p_sort => 'highest_pay', p_limit => 50) #>> '{items,1,title}', 'DISC Mid project', 'then the next highest');
select throws_ok($q$select public.search_open_jobs(p_sort => 'highest_pay')$q$, '22023', 'pay_type_required', 'highest pay needs a pay type (no cross-type comparison)');
select throws_ok($q$select public.search_open_jobs(p_sort => 'nearest')$q$, '22023', 'invalid_sort', 'nearest is not offered: there is no location data to compute it from');
-- pagination
select is(jsonb_array_length(public.search_open_jobs(p_query => 'DISC', p_limit => 1) -> 'items'), 1, 'a page holds only the requested number of rows');
select is((public.search_open_jobs(p_query => 'DISC', p_limit => 1) ->> 'total')::int, 4, 'the total does not depend on the page size');
select is(public.search_open_jobs(p_query => 'DISC', p_limit => 1) ->> 'has_more', 'true', 'there is a next page');
select is(public.search_open_jobs(p_query => 'DISC', p_limit => 1, p_offset => 3) ->> 'has_more', 'false', 'the last page says so');
select is((select count(distinct public.search_open_jobs(p_query => 'DISC', p_limit => 1, p_offset => g) #>> '{items,0,id}')::int from generate_series(0, 3) g), 4, 'paging walks every job exactly once');
select ok(jsonb_array_length(public.search_open_jobs(p_limit => 1000) -> 'items') <= 50, 'the page size is capped');
-- job detail
select is(public.get_job_detail(current_setting('t.d1')::uuid) ->> 'accepting_applications', 'true', 'the detail of an open job is readable and accepting');
select is(public.get_job_detail(current_setting('t.d1')::uuid) #>> '{company,badge}', 'demo_only', 'the detail carries the honest verification state');
select is(public.get_job_detail(current_setting('t.d1')::uuid) ->> 'applied', 'false', 'applied is false before applying');
select ok(public.get_job_detail(current_setting('t.d1')::uuid)::text !~* '(99DEMO|\+9100|@example\.test|1 Test Street|gstin|owner_id)', 'the detail shows no GSTIN, phone, e-mail or address of the company');
select throws_ok(format($q$select public.get_job_detail(%L)$q$, current_setting('t.d6')), 'P0002', 'not_found', 'a draft has no detail for freelancers');
select throws_ok(format($q$select public.get_job_detail(%L)$q$, current_setting('t.d4')), 'P0002', 'not_found', 'an expired job has no detail for people who did not apply');
select throws_ok(format($q$select public.get_job_detail(%L)$q$, current_setting('t.d5')), 'P0002', 'not_found', 'a closed job has no detail for people who did not apply');
select lives_ok(format($q$select public.apply_to_job(%L)$q$, current_setting('t.d1')), 'FA applies to the discovered job');
select is(public.get_job_detail(current_setting('t.d1')::uuid) ->> 'applied', 'true', 'the detail says the freelancer applied');
reset role;

select tests.act_as('ca');
select throws_ok($q$select public.search_open_jobs()$q$, 'P0002', 'not_found', 'companies have no freelancer feed');
select throws_ok(format($q$select public.get_job_detail(%L)$q$, current_setting('t.d1')), 'P0002', 'not_found', 'companies cannot use the freelancer detail function');
reset role;
select tests.act_anon();
select throws_ok($q$select public.search_open_jobs()$q$, '42501', null, 'anonymous callers cannot search');
select throws_ok($q$select public.get_job_detail('00000000-0000-4000-8000-0000000000ee')$q$, '42501', null, 'anonymous callers cannot read details');
reset role;

-- saved filters: own row only, never coordinates
select tests.act_as('fa');
select lives_ok($q$insert into public.user_preferences (user_id, job_filters) values (tests.u('fa'), '{"version":1,"industryIds":[2],"payType":"per_project"}')
  on conflict (user_id) do update set job_filters = excluded.job_filters$q$, 'FA saves job filters in their preferences');
select throws_ok($q$update public.user_preferences set job_filters = '{"version":1,"latitude":19.07}' where user_id = tests.u('fa')$q$, '23514', 'precise location', 'a precise location cannot be saved in filters');
select throws_ok($q$update public.user_preferences set job_filters = '{"version":1,"coords":[1,2]}' where user_id = tests.u('fa')$q$, '23514', 'precise location', 'coordinates cannot be saved in any form');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from public.user_preferences where user_id = tests.u('fa')), 0, 'another freelancer cannot read saved filters');
reset role;

-- ===========================================================================
-- 15. Apply flow, saved jobs, job reports, Job Offers
-- ===========================================================================
-- FC (verified, with CV) applies to D2 (company B). FD is not verified. FB/FA are used for rejections.
select tests.act_as('fc');
select is(public.application_preview(current_setting('t.d2')::uuid) ->> 'eligible', 'true', 'the preview says an eligible freelancer can apply');
select is(public.application_preview(current_setting('t.d2')::uuid) #>> '{job,company_name}', 'Demo Company B (test)', 'the preview names the company that will receive the application');
select isnt(public.application_preview(current_setting('t.d2')::uuid) #>> '{cv,id}', null, 'the preview shows the CV version that would be sent');
select is(public.application_preview(current_setting('t.d2')::uuid) #>> '{cv,id}', (select current_cv_version_id::text from public.freelancer_private where freelancer_id = tests.u('fc')), 'and it is the currently selected CV');
select isnt(public.application_preview(current_setting('t.d2')::uuid) #>> '{snapshot,display_name}', null, 'the preview shows the profile information that would be sent');
select ok(public.application_preview(current_setting('t.d2')::uuid)::text !~* '(@example|age_years|legal_name|"pan)', 'the preview contains no e-mail, age, legal name or PAN');
select is((public.application_preview(current_setting('t.d2')::uuid) ->> 'note_max')::int, 1000, 'the optional note has a bounded length');
select is(jsonb_array_length(public.application_preview(current_setting('t.d2')::uuid) -> 'blockers'), 0, 'no blockers for an eligible applicant');
select lives_ok($q$select set_config('t.app_d2', public.apply_to_job(current_setting('t.d2')::uuid, '  Happy to help with this  ')::text, true)$q$, 'the first application succeeds');
select is((select status::text from public.applications where id = current_setting('t.app_d2')::uuid), 'applied', 'the initial status is Applied, set by the server');
select is((select note from public.applications where id = current_setting('t.app_d2')::uuid), 'Happy to help with this', 'the note is stored trimmed');
select throws_ok($q$select public.apply_to_job(current_setting('t.d2')::uuid)$q$, '23505', 'already_applied', 'a second application is blocked with a helpful token');
select is((select count(*)::int from public.applications where job_id = current_setting('t.d2')::uuid and freelancer_id = tests.u('fc')), 1, 'the database keeps exactly one application per freelancer and job');
select ok(public.application_preview(current_setting('t.d2')::uuid) -> 'blockers' @> '[{"code":"already_applied"}]'::jsonb, 'the preview now explains that they already applied');
select is(public.application_preview(current_setting('t.d2')::uuid) ->> 'eligible', 'false', 'and is no longer eligible');
select throws_ok(format($q$insert into public.applications (job_id, freelancer_id, status, cv_version_id) values (%L, tests.u('fc'), 'hired', (select current_cv_version_id from public.freelancer_private where freelancer_id = tests.u('fc')))$q$, current_setting('t.d3')), '42501', null, 'a client cannot insert an application with a status of its choice');
select throws_ok($q$update public.applications set status = 'shortlisted' where freelancer_id = tests.u('fc')$q$, '42501', null, 'a client cannot change an application status');
select throws_ok($q$select public.update_application_status(current_setting('t.app_d2')::uuid, 'shortlisted')$q$, 'P0002', 'not_found', 'nor through the company function');
reset role;

-- later profile and CV changes never rewrite the submitted snapshot or its CV
update public.freelancer_profiles set headline = 'Changed after applying (test)' where freelancer_id = tests.u('fc');
insert into public.cv_versions (id, freelancer_id, storage_path, mime_type, size_bytes) values
  ('40000000-0000-4000-8000-0000000000c9', tests.u('fc'), tests.u('fc') || '/cv-c-newer.pdf', 'application/pdf', 1000);
update public.freelancer_private set current_cv_version_id = '40000000-0000-4000-8000-0000000000c9' where freelancer_id = tests.u('fc');
select isnt((select snapshot ->> 'headline' from public.application_snapshots where application_id = current_setting('t.app_d2')::uuid), 'Changed after applying (test)', 'the snapshot keeps the headline that was submitted');
select isnt((select cv_version_id::text from public.applications where id = current_setting('t.app_d2')::uuid), '40000000-0000-4000-8000-0000000000c9', 'the application keeps the CV version that was submitted');

-- what the company receives
select tests.act_as('cb');
select isnt(public.get_applicant_detail(current_setting('t.app_d2')::uuid) #>> '{candidate,display_name}', null, 'company B (owner of D2) can read the application');
select ok(public.get_applicant_detail(current_setting('t.app_d2')::uuid)::text !~* '(@example|age_years|legal_name|"pan|Changed after applying)', 'it gets only permitted data: no e-mail, age, legal name, PAN, or later edits');
select is((select count(*)::int from public.freelancer_private where freelancer_id = tests.u('fc')), 0, 'company B still cannot read the freelancers private row');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.get_applicant_detail(current_setting('t.app_d2')::uuid)$q$, 'P0002', 'not_found', 'another company cannot read the application');
reset role;

-- Job Offers: the application appears for its owner only
select tests.act_as('fc');
select ok(exists (select 1 from jsonb_array_elements(public.list_my_applications() -> 'items') i where i ->> 'id' = current_setting('t.app_d2') and i ->> 'status' = 'applied' and i ->> 'job_title' = 'DISC Remote copywriter'), 'the application appears in Job Offers with its status');
select is(public.get_my_application(current_setting('t.app_d2')::uuid) #>> '{application,status}', 'applied', 'the freelancer can open their application');
select is(public.get_my_application(current_setting('t.app_d2')::uuid) #>> '{company,name}', 'Demo Company B (test)', 'and see which company received it');
select is(public.get_my_application(current_setting('t.app_d2')::uuid) #>> '{sent,phone_shared}', 'true', 'and that their phone was shared');
select ok(public.get_my_application(current_setting('t.app_d2')::uuid)::text !~* '(@example|age_years|"pan)', 'without any private data in that view');
select is(jsonb_array_length(public.get_my_application(current_setting('t.app_d2')::uuid) -> 'history'), 1, 'the status history starts with Applied');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from jsonb_array_elements(public.list_my_applications() -> 'items') i where i ->> 'id' = current_setting('t.app_d2')), 0, 'another freelancer does not see it in their Job Offers');
select throws_ok($q$select public.get_my_application(current_setting('t.app_d2')::uuid)$q$, 'P0002', 'not_found', 'nor open it');
select is((select count(*)::int from public.applications where id = current_setting('t.app_d2')::uuid), 0, 'nor read it directly');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.list_my_applications()$q$, 'P0002', 'not_found', 'companies have no Job Offers');
select throws_ok($q$select public.application_preview(current_setting('t.d2')::uuid)$q$, 'P0002', 'not_found', 'companies cannot use the apply preview');
reset role;
select tests.act_anon();
select throws_ok($q$select public.apply_to_job(current_setting('t.d2')::uuid)$q$, '42501', null, 'anonymous callers cannot apply');
select throws_ok($q$select public.application_preview(current_setting('t.d2')::uuid)$q$, '42501', null, 'nor preview');
reset role;

-- eligibility: verification, closed, expired, draft, profile
select tests.act_as('fd');
select ok(public.application_preview(current_setting('t.d3')::uuid) -> 'blockers' @> '[{"code":"verification_required"}]'::jsonb, 'an unverified freelancer is told verification is required');
select throws_ok($q$select public.apply_to_job(current_setting('t.d3')::uuid)$q$, '42501', 'verification_required', 'and the database refuses the application');
reset role;
select tests.act_as('fb');
select throws_ok(format($q$select public.apply_to_job(%L)$q$, current_setting('t.d4')), '23514', 'job_not_open', 'an expired job cannot be applied to');
select throws_ok(format($q$select public.apply_to_job(%L)$q$, current_setting('t.d5')), '23514', 'job_not_open', 'a closed job cannot be applied to');
select throws_ok(format($q$select public.apply_to_job(%L)$q$, current_setting('t.d6')), '23514', 'job_not_open', 'a draft cannot be applied to');
select throws_ok(format($q$select public.apply_to_job(%L)$q$, current_setting('t.jm_fill')), '23514', 'job_not_open', 'a filled job cannot be applied to');
select throws_ok(format($q$select public.application_preview(%L)$q$, current_setting('t.d5')), 'P0002', 'not_found', 'the apply preview does not reveal a closed job to someone who did not apply');
reset role;
select tests.act_as('fc');
select ok(public.application_preview(current_setting('t.jm1')::uuid) -> 'blockers' @> '[{"code":"job_closed"}]'::jsonb, 'for a job they applied to that later closed, the preview says it is closed');
reset role;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-4000-8000-0000000000f5', 'fe@example.test', '{"account_type":"freelancer","display_name":"Freelancer E (test)"}');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000f5', true), set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f5","role":"authenticated"}', true);
set local role authenticated;
select ok(public.application_preview(current_setting('t.d3')::uuid) -> 'blockers' @> '[{"code":"profile_incomplete"}]'::jsonb and public.application_preview(current_setting('t.d3')::uuid) -> 'blockers' @> '[{"code":"cv_required"}]'::jsonb, 'someone without a finished profile and CV is told exactly what is missing');
reset role;

-- saved jobs
select tests.act_as('fc');
select lives_ok($q$select public.save_job(current_setting('t.d3')::uuid)$q$, 'FC saves an open job');
select lives_ok($q$select public.save_job(current_setting('t.d3')::uuid)$q$, 'saving twice is harmless');
select lives_ok($q$select public.save_job(current_setting('t.d8')::uuid)$q$, 'FC saves a second job');
select is((public.list_saved_jobs() ->> 'total')::int, 2, 'the saved list has both, once each');
select is(public.get_job_detail(current_setting('t.d3')::uuid) ->> 'saved', 'true', 'the job detail says the job is saved');
select throws_ok(format($q$select public.save_job(%L)$q$, current_setting('t.d4')), '23514', 'job_not_open', 'an expired job cannot be saved');
select throws_ok(format($q$select public.save_job(%L)$q$, current_setting('t.d5')), '23514', 'job_not_open', 'a closed job cannot be saved');
select throws_ok(format($q$select public.save_job(%L)$q$, current_setting('t.d6')), '23514', 'job_not_open', 'a draft cannot be saved');
select throws_ok($q$insert into public.saved_jobs (freelancer_id, job_id) values (tests.u('fc'), current_setting('t.d1')::uuid)$q$, '42501', null, 'saved jobs cannot be written directly (only through the function)');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from public.saved_jobs), 0, 'another freelancer cannot read FCs saved jobs');
select is((public.list_saved_jobs() ->> 'total')::int, 0, 'and has their own empty list');
select lives_ok($q$select public.unsave_job(current_setting('t.d3')::uuid)$q$, 'unsaving something they never saved is harmless');
reset role;
select tests.act_as('fc');
select is((public.list_saved_jobs() ->> 'total')::int, 2, 'and it did not touch FCs saves');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.save_job(current_setting('t.d3')::uuid)$q$, '42501', 'only_freelancers_can_save', 'companies cannot save jobs');
reset role;
-- historical saves stay, honestly labelled
update public.jobs set state = 'closed', closed_at = now() where id = current_setting('t.d3')::uuid;
update public.jobs set deadline_at = now() - interval '1 hour' where id = current_setting('t.d8')::uuid;
select tests.act_as('fc');
select is((select i ->> 'availability' from jsonb_array_elements(public.list_saved_jobs() -> 'items') i where i ->> 'id' = current_setting('t.d3')), 'closed', 'a saved job that closed is kept and labelled closed');
select is((select i ->> 'availability' from jsonb_array_elements(public.list_saved_jobs() -> 'items') i where i ->> 'id' = current_setting('t.d8')), 'expired', 'a saved job past its deadline is labelled expired');
select lives_ok($q$select public.unsave_job(current_setting('t.d3')::uuid)$q$, 'unsave removes it');
select is((public.list_saved_jobs() ->> 'total')::int, 1, 'and only that one');
select is(public.get_job_detail(current_setting('t.d1')::uuid) ->> 'saved', 'false', 'an unsaved job is shown as not saved');
reset role;

-- reports
select tests.act_as('fc');
select lives_ok($q$select public.report_job(current_setting('t.d2')::uuid, 'fake_or_misleading_job', '  The pay does not match the description  ')$q$, 'a freelancer reports a job they can see');
select throws_ok($q$select public.report_job(current_setting('t.d2')::uuid, 'spam_or_duplicate')$q$, '23505', 'already_reported', 'a second report of the same job is refused while the first is open');
select throws_ok($q$select public.report_job(current_setting('t.d1')::uuid, 'because')$q$, '22023', 'invalid_category', 'an unknown category is refused');
select throws_ok(format($q$select public.report_job(%L, 'other')$q$, current_setting('t.d5')), 'P0002', 'not_found', 'a job they cannot see cannot be reported');
select lives_ok(format($q$select public.report_job(%L, 'other', repeat('x', 900))$q$, current_setting('t.d1')), 'long details are accepted but bounded');
select is((select max(char_length(details))::int from public.reports where reporter_id = tests.u('fc')), 900, 'details of up to 1000 characters are kept');
select is((select count(*)::int from public.reports), 2, 'the reporter reads their own reports');
select throws_ok($q$insert into public.reports (target_type, job_id, reporter_id, category) values ('job', current_setting('t.d1')::uuid, tests.u('fc'), 'other')$q$, '42501', null, 'reports cannot be inserted directly');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from public.reports), 0, 'another freelancer cannot read reports');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.report_job(current_setting('t.d2')::uuid, 'other')$q$, '42501', 'only_freelancers_can_report', 'companies cannot file job reports');
select is((select count(*)::int from public.reports), 0, 'the company whose job was reported cannot read the reports');
reset role;
select tests.act_as('adm');
select is((select count(*)::int from public.reports), 2, 'a moderator can read all reports');
reset role;
select ok(not has_function_privilege('anon', 'public.save_job(uuid)', 'EXECUTE') and not has_function_privilege('anon', 'public.report_job(uuid,text,text)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.list_my_applications(int,int)', 'EXECUTE') and not has_function_privilege('anon', 'public.application_preview(uuid)', 'EXECUTE'), 'anon cannot execute the apply, save, report or offers functions');

-- ===========================================================================
-- 16. Company application pipeline: list, status actions, notes, hire/project
-- ===========================================================================
-- Application t.app_d2: FC applied to D2 (company B). It is still Applied here.
select tests.act_as('cb');
select is(public.list_job_applicants(current_setting('t.d2')::uuid) #>> '{status_counts,applied}', '1', 'the owner sees one Applied application in the counts');
select is(public.list_job_applicants(current_setting('t.d2')::uuid) #>> '{status_counts,all}', '1', 'and a total of one');
select is(public.list_job_applicants(current_setting('t.d2')::uuid) #>> '{items,0,application_id}', current_setting('t.app_d2'), 'the row is the application');
select isnt(public.list_job_applicants(current_setting('t.d2')::uuid) #>> '{items,0,display_name}', null, 'the row has the applicant display name');
select ok(jsonb_typeof(public.list_job_applicants(current_setting('t.d2')::uuid) #> '{items,0,relevant_skills}') = 'array', 'and relevant skills as a list');
select ok((public.list_job_applicants(current_setting('t.d2')::uuid) #>> '{items,0,portfolio_count}')::int >= 0, 'and portfolio availability');
select ok(public.list_job_applicants(current_setting('t.d2')::uuid)::text !~* '(score|rank|match_|@example|age_years|legal_name|"pan|"phone|storage_path|"ref")', 'the list has no ranking, e-mail, age, PAN, phone or file reference');
select is(jsonb_array_length(public.list_job_applicants(current_setting('t.d2')::uuid, 'shortlisted') -> 'items'), 0, 'the Shortlisted filter is empty at first');
select is((public.list_my_jobs() -> 'items') @> jsonb_build_array(jsonb_build_object('id', current_setting('t.d2'), 'application_count', 1, 'new_count', 1)), true, 'Company Home lists the job with its application and new counts');
select is(public.get_application_project(current_setting('t.app_d2')::uuid)::text, null, 'no project exists before hiring');
select throws_ok($q$select public.update_application_status(current_setting('t.app_d2')::uuid, 'applied')$q$, '22023', null, 'a status cannot be moved back to Applied');
select throws_ok($q$select public.update_application_status(current_setting('t.app_d2')::uuid, 'shortlisted')$q$, '23514', null, 'Shortlist requires the application to be Viewed first');
select lives_ok($q$select public.open_application(current_setting('t.app_d2')::uuid)$q$, 'the owner marks it Viewed');
select lives_ok($q$select public.update_application_status(current_setting('t.app_d2')::uuid, 'shortlisted', 'Strong samples')$q$, 'then Shortlisted');
select is(public.list_job_applicants(current_setting('t.d2')::uuid, 'shortlisted') #>> '{total}', '1', 'the Shortlisted filter now has it');
select is(public.list_job_applicants(current_setting('t.d2')::uuid) #>> '{status_counts,shortlisted}', '1', 'and the counts follow');
select is((select count(*)::int from public.application_status_history where application_id = current_setting('t.app_d2')::uuid and actor_id = tests.u('cb') and to_status = 'shortlisted' and reason = 'Strong samples'), 1, 'the history records actor, status and reason');
select ok((select bool_and(created_at is not null) from public.application_status_history where application_id = current_setting('t.app_d2')::uuid), 'and a timestamp');
select ok((select decided_at is null from public.applications where id = current_setting('t.app_d2')::uuid), 'a shortlist is not a final decision');

-- private notes: company B only
select lives_ok($q$insert into public.employer_private_notes (application_id, company_id, author_id, body)
  values (current_setting('t.app_d2')::uuid, public.application_company_id(current_setting('t.app_d2')::uuid), auth.uid(), 'Call on Monday (test note)')$q$, 'the owner adds a private note');
select is((select count(*)::int from public.employer_private_notes where application_id = current_setting('t.app_d2')::uuid), 1, 'and reads it back');
select ok(public.get_applicant_detail(current_setting('t.app_d2')::uuid)::text !~* 'Call on Monday', 'the applicant detail payload carries no notes');
reset role;

select tests.act_as('ca');
select throws_ok($q$select public.list_job_applicants(current_setting('t.d2')::uuid)$q$, 'P0002', 'not_found', 'company A cannot list company Bs applicants');
select throws_ok($q$select public.open_application(current_setting('t.app_d2')::uuid)$q$, 'P0002', 'not_found', 'nor mark them Viewed');
select throws_ok($q$select public.update_application_status(current_setting('t.app_d2')::uuid, 'rejected')$q$, 'P0002', 'not_found', 'nor reject');
select throws_ok($q$select public.hire_applicant(current_setting('t.app_d2')::uuid)$q$, 'P0002', 'not_found', 'nor hire');
select throws_ok($q$select public.get_application_project(current_setting('t.app_d2')::uuid)$q$, 'P0002', 'not_found', 'nor read its project');
select is((select count(*)::int from public.employer_private_notes where application_id = current_setting('t.app_d2')::uuid), 0, 'nor read company Bs notes');
select throws_ok($q$insert into public.employer_private_notes (application_id, company_id, author_id, body)
  values (current_setting('t.app_d2')::uuid, public.application_company_id(current_setting('t.app_d2')::uuid), auth.uid(), 'x')$q$, '42501', null, 'nor write one');
reset role;

select tests.act_as('fc');
select is((select count(*)::int from public.employer_private_notes), 0, 'the freelancer cannot read any employer notes');
select throws_ok($q$select public.update_application_status(current_setting('t.app_d2')::uuid, 'rejected')$q$, 'P0002', 'not_found', 'the freelancer cannot change their own status');
select is(public.get_my_application(current_setting('t.app_d2')::uuid) #>> '{application,status}', 'shortlisted', 'the freelancer sees the Shortlisted status');
select ok(exists (select 1 from jsonb_array_elements(public.list_my_applications() -> 'items') i where i ->> 'id' = current_setting('t.app_d2') and i ->> 'status' = 'shortlisted'), 'in Job Offers');
select ok((select count(*) from public.notifications where recipient_id = tests.u('fc') and type = 'application_status_changed') >= 2, 'the freelancer received notifications for Viewed and Shortlisted');
select ok(public.get_my_application(current_setting('t.app_d2')::uuid)::text !~* 'Call on Monday', 'and never contain the employer note');
reset role;

-- hire: atomic, idempotent, project linked
select tests.act_as('cb');
select lives_ok($q$select set_config('t.proj_d2', public.hire_applicant(current_setting('t.app_d2')::uuid)::text, true)$q$, 'the owner hires the shortlisted applicant');
select is(public.hire_applicant(current_setting('t.app_d2')::uuid)::text, current_setting('t.proj_d2'), 'a retried hire returns the same project');
select is((select count(*)::int from public.projects where application_id = current_setting('t.app_d2')::uuid), 1, 'and creates no duplicate');
select is(public.get_application_project(current_setting('t.app_d2')::uuid) ->> 'id', current_setting('t.proj_d2'), 'the project is linked to the application');
select is(public.get_application_project(current_setting('t.app_d2')::uuid) ->> 'state', 'setup', 'and waits in Setup until activated');
select is(public.list_job_applicants(current_setting('t.d2')::uuid) #>> '{status_counts,hired}', '1', 'the Hired count follows');
select throws_ok($q$select public.update_application_status(current_setting('t.app_d2')::uuid, 'rejected')$q$, '23514', null, 'a hired application cannot be rejected');
select lives_ok($q$select public.set_project_state(current_setting('t.proj_d2')::uuid, 'active')$q$, 'the owner activates the project after confirming');
select is(public.get_application_project(current_setting('t.app_d2')::uuid) ->> 'state', 'active', 'and it is Active');
reset role;

select tests.act_as('fc');
select ok(exists (select 1 from public.notifications where recipient_id = tests.u('fc') and title = 'You were hired'), 'the freelancer was notified of the hire');
reset role;
select tests.act_anon();
select throws_ok($q$select public.list_job_applicants(current_setting('t.d2')::uuid)$q$, '42501', null, 'anon cannot list applicants');
reset role;
select ok(not has_function_privilege('anon', 'public.get_application_project(uuid)', 'EXECUTE'), 'anon cannot execute get_application_project');

-- ===========================================================================
-- 17. Project workroom API: overview, tasks, milestones, files, deliverables, closure
-- ===========================================================================
-- Project t.proj_d2: company B (cb) and freelancer FC. Members: cb and fc only.
select set_config('t.task_a', (select id::text from public.project_tasks where project_id = current_setting('t.project')::uuid limit 1), false);
select set_config('t.ms_other', (select id::text from public.project_milestones where project_id = current_setting('t.project')::uuid limit 1), false);
select tests.act_as('cb');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{project,state}', 'active', 'the owning company sees the project overview');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{parties,company,name}', 'Demo Company B (test)', 'the company party is copied into the project snapshot');
select isnt(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{parties,freelancer,name}', null, 'and so is the freelancer party');
select isnt(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{scope,description}', null, 'the accepted job scope is part of the project');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{viewer,role}', 'company', 'the viewer role is reported');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) ->> 'next_action', 'add_tasks', 'the company is told to add tasks first');
select ok(public.get_project_overview(current_setting('t.proj_d2')::uuid) #> '{viewer,next_states}' @> '["completed"]'::jsonb, 'allowed next states are listed for the company');
select lives_ok($q$select public.update_project_dates(current_setting('t.proj_d2')::uuid, current_date, current_date + 30)$q$, 'the company sets project dates');
select throws_ok($q$select public.update_project_dates(current_setting('t.proj_d2')::uuid, current_date + 5, current_date)$q$, '23514', null, 'a due date before the start date is refused');

select lives_ok($q$insert into public.project_milestones (project_id, title, expected_output, due_date, created_by)
  values (current_setting('t.proj_d2')::uuid, 'First draft (test)', 'A draft', current_date + 7, tests.u('cb'))$q$, 'the company adds a milestone');
select set_config('t.ms1', (select id::text from public.project_milestones where project_id = current_setting('t.proj_d2')::uuid), false);
select lives_ok($q$insert into public.project_tasks (project_id, title, assignee_id, due_date, priority, milestone_id, created_by)
  values (current_setting('t.proj_d2')::uuid, 'Task one (test)', tests.u('fc'), current_date - 1, 'high', current_setting('t.ms1')::uuid, tests.u('cb'))$q$, 'the company creates a task for the freelancer');
select set_config('t.task1', (select id::text from public.project_tasks where project_id = current_setting('t.proj_d2')::uuid), false);
select throws_ok(format($q$insert into public.project_tasks (project_id, title, milestone_id, created_by)
  values (%L, 'Cross (test)', %L, tests.u('cb'))$q$, current_setting('t.proj_d2'), current_setting('t.ms_other')), '23514', null, 'a task cannot link another projects milestone');
select throws_ok($q$insert into public.project_tasks (project_id, title, assignee_id, created_by)
  values (current_setting('t.proj_d2')::uuid, 'Bad assignee (test)', tests.u('fb'), tests.u('cb'))$q$, '23514', 'participant', 'a task cannot be assigned to an outsider');
select is((select jsonb_array_length(public.list_project_tasks(current_setting('t.proj_d2')::uuid))), 1, 'the task list has the task');
select is(public.list_project_tasks(current_setting('t.proj_d2')::uuid) #>> '{0,overdue}', 'true', 'an open task past its due date is overdue');
select is(public.list_project_tasks(current_setting('t.proj_d2')::uuid) #>> '{0,milestone,title}', 'First draft (test)', 'and shows its milestone');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{progress,overdue_tasks}', '1', 'the overview counts overdue tasks');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{progress,open_tasks}', '1', 'and open tasks');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{progress,milestones_due_soon}', '1', 'and milestones due soon');
select lives_ok($q$update public.project_tasks set assignee_id = tests.u('cb'), due_date = current_date + 3 where id = current_setting('t.task1')::uuid$q$, 'the company reassigns the task and moves its due date');
select lives_ok($q$update public.project_tasks set assignee_id = tests.u('fc') where id = current_setting('t.task1')::uuid$q$, 'and assigns it back');
select ok((select count(*) from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'task_reassigned') = 2, 'each reassignment is in the activity history');
select ok((select count(*) from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'task_due_changed') = 1, 'and the due date change');
select ok((select count(*) from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'milestone_created') = 1, 'and milestone creation');
select throws_ok($q$update public.project_milestones set status = 'approved' where id = current_setting('t.ms1')::uuid$q$, '23514', 'invalid milestone transition', 'a milestone cannot jump to approved');
select lives_ok($q$update public.project_milestones set status = 'in_progress' where id = current_setting('t.ms1')::uuid$q$, 'a milestone can start');
select is((public.list_project_milestones(current_setting('t.proj_d2')::uuid) #>> '{0,tasks_total}'), '1', 'milestones count their tasks');
reset role;

-- freelancer FC: works on the assigned task only
select tests.act_as('fc');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{viewer,role}', 'freelancer', 'the hired freelancer sees the overview with the freelancer role');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) ->> 'next_action', 'work_on_tasks', 'and is told to work on tasks');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{viewer,next_states}', '[]', 'the freelancer is offered no project state changes');
select throws_ok($q$select public.update_project_dates(current_setting('t.proj_d2')::uuid, null, null)$q$, 'P0002', 'not_found', 'the freelancer cannot change project dates');
select throws_ok($q$update public.project_tasks set title = 'Renamed' where id = current_setting('t.task1')::uuid$q$, '42501', null, 'the freelancer cannot edit task details');
select lives_ok($q$update public.project_tasks set status = 'in_progress' where id = current_setting('t.task1')::uuid$q$, 'but moves the task status');
select throws_ok($q$insert into public.project_tasks (project_id, title, created_by) values (current_setting('t.proj_d2')::uuid, 'FC task', tests.u('fc'))$q$, '42501', null, 'the freelancer cannot create tasks');
select throws_ok($q$insert into public.project_milestones (project_id, title, created_by) values (current_setting('t.proj_d2')::uuid, 'FC ms', tests.u('fc'))$q$, '42501', null, 'nor milestones');
select throws_ok($q$update public.project_milestones set status = 'approved' where id = current_setting('t.ms1')::uuid$q$, '42501', null, 'nor approve a milestone');
select throws_ok($q$update public.project_milestones set amount_paise = 1 where id = current_setting('t.ms1')::uuid$q$, '42501', null, 'nor change milestone terms');
select lives_ok($q$update public.project_milestones set status = 'submitted' where id = current_setting('t.ms1')::uuid$q$, 'but submits an in-progress milestone');
select lives_ok($q$select set_config('t.c1', public.add_task_comment(current_setting('t.task1')::uuid, '  Working on it  ')::text, true)$q$, 'a member comments on a task');
select is(public.list_task_comments(current_setting('t.task1')::uuid) #>> '{0,body}', 'Working on it', 'the comment is stored trimmed');
select throws_ok($q$select public.add_task_comment(current_setting('t.task1')::uuid, '   ')$q$, '22023', null, 'an empty comment is refused');
-- files: registered rows, task link, visible to members
select lives_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, original_name, mime_type, size_bytes, task_id, version_label)
  values (current_setting('t.proj_d2')::uuid, tests.u('fc'), 'project-files', current_setting('t.proj_d2') || '/w1/work.pdf', 'work.pdf', 'application/pdf', 1000, current_setting('t.task1')::uuid, 'v1')$q$, 'the freelancer registers a work file linked to a task');
select throws_ok(format($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes, task_id)
  values (%L, tests.u('fc'), 'project-files', %L || '/w2/x.pdf', 'application/pdf', 10, %L)$q$, current_setting('t.proj_d2'), current_setting('t.proj_d2'), current_setting('t.task_a')), '23514', null, 'a file cannot link a task of another project');
select is(public.list_project_files(current_setting('t.proj_d2')::uuid) #>> '{0,uploader,is_me}', 'true', 'the file list shows the uploader');
select is(public.list_project_files(current_setting('t.proj_d2')::uuid) #>> '{0,task,title}', 'Task one (test)', 'and the linked task');
select is(public.list_project_files(current_setting('t.proj_d2')::uuid) #>> '{0,version_label}', 'v1', 'and the version label');
select is(public.list_project_files(current_setting('t.proj_d2')::uuid) #>> '{0,can_remove}', 'true', 'the uploader may remove it');
reset role;

-- non-members: no access to anything
select tests.act_as('fb');
select throws_ok($q$select public.get_project_overview(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'a freelancer who was not hired cannot open the project');
select throws_ok($q$select public.list_project_tasks(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'or list its tasks');
select throws_ok($q$select public.list_project_files(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'or its files');
select throws_ok($q$select public.list_task_comments(current_setting('t.task1')::uuid)$q$, 'P0002', 'not_found', 'or comments');
select throws_ok($q$select public.add_task_comment(current_setting('t.task1')::uuid, 'hi')$q$, 'P0002', 'not_found', 'or comment');
select is((select count(*)::int from public.project_tasks), 0, 'direct reads return no tasks');
select is((select count(*)::int from public.project_files), 0, 'no files');
select is((select count(*)::int from public.projects where id = current_setting('t.proj_d2')::uuid), 0, 'and no project row');
select throws_ok(format($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (%L, tests.u('fb'), 'project-files', %L || '/x/y.pdf', 'application/pdf', 10)$q$, current_setting('t.proj_d2'), current_setting('t.proj_d2')), '42501', null, 'and cannot register a file');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.get_project_overview(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'another company cannot open the project');
select throws_ok($q$select public.list_project_activity(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'or read its activity');
select is((select count(*)::int from public.project_tasks where id = current_setting('t.task1')::uuid), 0, 'and cannot see or touch its tasks');
reset role;
select tests.act_as('fa');
select throws_ok($q$select public.get_project_overview(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'a freelancer of another project cannot open it');
reset role;
select tests.act_anon();
select throws_ok($q$select public.get_project_overview(current_setting('t.proj_d2')::uuid)$q$, '42501', null, 'anonymous callers cannot open it');
reset role;

-- deliverable flow and review
select tests.act_as('cb');
select lives_ok($q$insert into public.deliverables (project_id, milestone_id, title, acceptance_criteria, created_by)
  values (current_setting('t.proj_d2')::uuid, current_setting('t.ms1')::uuid, 'Logo set (test)', 'Three variants', tests.u('cb'))$q$, 'the company defines a deliverable');
select set_config('t.del1', (select id::text from public.deliverables where project_id = current_setting('t.proj_d2')::uuid), false);
reset role;
select tests.act_as('fc');
select lives_ok($q$select set_config('t.v1', public.submit_deliverable(current_setting('t.del1')::uuid, 'link', null, 'https://www.figma.com/file/work', 'First version')::text, true)$q$, 'the freelancer submits a link version');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{progress,deliverables_waiting}', '1', 'it waits for review');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{project,state}', 'in_review', 'the project moves to In review');
reset role;
select tests.act_as('cb');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) ->> 'next_action', 'review_deliverables', 'the company is told to review');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{0,versions,0,version_no}', '1', 'versions are listed');
select throws_ok($q$select public.review_deliverable(current_setting('t.v1')::uuid, 'changes_requested', 'no')$q$, '23514', null, 'changes need real feedback');
select lives_ok($q$select public.review_deliverable(current_setting('t.v1')::uuid, 'approved')$q$, 'the company approves');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{0,versions,0,review,decision}', 'approved', 'the review is shown');
reset role;

-- ---- 18. Deliverable review loop: setup, change events, link rules, v1 -> changes -> v2 -> approved, history, outsiders -----------
select tests.act_as('cb');
select lives_ok($q$insert into public.deliverables (project_id, task_id, title, description, acceptance_criteria, expected_format, due_date, created_by)
  values (current_setting('t.proj_d2')::uuid, current_setting('t.task1')::uuid, 'Brand sheet (test)', 'One page', 'Colours listed', 'PDF or a Figma link', current_date + 10, tests.u('cb'))$q$,
  'the company defines a deliverable with a format, due date and task');
select set_config('t.del2', (select id::text from public.deliverables where title = 'Brand sheet (test)'), false);
select is((select expected_format from public.deliverables where id = current_setting('t.del2')::uuid), 'PDF or a Figma link', 'the expected format is stored');
select ok((select count(*) from public.project_activity where action = 'deliverable_created' and project_id = current_setting('t.proj_d2')::uuid) >= 2, 'creating a deliverable is in the activity history');
select throws_ok($q$update public.deliverables set title = 'direct edit' where id = current_setting('t.del2')::uuid$q$, '42501', null, 'the agreed text cannot be edited directly');
select throws_ok($q$select public.update_deliverable(current_setting('t.del2')::uuid, 'Brand sheet v2 (test)', 'One page', 'Colours listed', 'PDF', current_date + 12, null, current_setting('t.task1')::uuid, '')$q$, '22023', 'reason_required', 'a change needs a recorded reason');
select throws_ok(format($q$select public.update_deliverable(%L, 'X (test)', null, null, null, null, %L, null, 'moving it around')$q$, current_setting('t.del2'), current_setting('t.ms_other')), '23514', null, 'a deliverable cannot link another projects milestone');
select lives_ok($q$select public.update_deliverable(current_setting('t.del2')::uuid, 'Brand sheet v2 (test)', 'One page', 'Colours listed', 'PDF', current_date + 12, null, current_setting('t.task1')::uuid, 'Client asked for a later date')$q$, 'the company changes the due date and title with a reason');
select is((select count(*)::int from public.deliverable_changes where deliverable_id = current_setting('t.del2')::uuid), 1, 'a change event is recorded');
select is((select before ->> 'title' from public.deliverable_changes where deliverable_id = current_setting('t.del2')::uuid), 'Brand sheet (test)', 'it keeps the original agreed title');
select is((select actor_id::text from public.deliverable_changes where deliverable_id = current_setting('t.del2')::uuid), tests.u('cb')::text, 'and who approved the change');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,changes,0,reason}', 'Client asked for a later date', 'the change history is readable by members');
select throws_ok($q$update public.deliverable_changes set reason = 'rewritten'$q$, '42501', null, 'change events cannot be edited');
reset role;
select throws_ok($q$delete from public.deliverable_changes$q$, '42501', 'append-only', 'or deleted, even by server sessions');
select tests.act_as('fc');
select throws_ok($q$select public.update_deliverable(current_setting('t.del2')::uuid, 'Mine', null, null, null, null, null, null, 'because I said')$q$, 'P0002', 'not_found', 'the freelancer cannot change the agreed deliverable');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,changes,0,by}', 'Demo Company B (test)', 'but sees that the company changed it and who');
-- links: named hosts, https, no tricks
select throws_ok($q$select public.submit_deliverable(current_setting('t.del2')::uuid, 'link', null, 'https://evil.example.test/x')$q$, '23514', 'link_not_allowed', 'an unknown host is refused');
select throws_ok($q$select public.submit_deliverable(current_setting('t.del2')::uuid, 'link', null, 'https://figma.com@evil.example.test/x')$q$, '23514', 'link_not_allowed', 'a user-info trick is refused');
select throws_ok($q$select public.submit_deliverable(current_setting('t.del2')::uuid, 'link', null, 'https://evil.example.test/figma.com')$q$, '23514', 'link_not_allowed', 'a host hidden in the path is refused');
select throws_ok($q$select public.submit_deliverable(current_setting('t.del2')::uuid, 'link', null, 'javascript:alert(1)')$q$, '23514', 'link_not_allowed', 'a script link is refused');
select ok(public.deliverable_link_allowed('https://www.figma.com/file/abc') and public.deliverable_link_allowed('https://github.com/org/repo') and public.deliverable_link_allowed('https://drive.google.com/x') and public.deliverable_link_allowed('https://youtu.be/x') and not public.deliverable_link_allowed('http://github.com/x'), 'Figma, GitHub, Drive and video links are allowed over https only');
-- unsafe file names cannot be registered; a valid file can
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, original_name, mime_type, size_bytes)
  values (current_setting('t.proj_d2')::uuid, tests.u('fc'), 'deliverables', current_setting('t.proj_d2') || '/d/a.pdf', '../../etc/passwd.pdf', 'application/pdf', 10)$q$, '23514', null, 'a file name with path characters is refused');
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, original_name, mime_type, size_bytes)
  values (current_setting('t.proj_d2')::uuid, tests.u('fc'), 'deliverables', current_setting('t.proj_d2') || '/d/b.exe', 'ok.pdf', 'application/x-msdownload', 10)$q$, '23514', null, 'a disallowed type is refused');
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, original_name, mime_type, size_bytes)
  values (current_setting('t.proj_d2')::uuid, tests.u('fc'), 'deliverables', current_setting('t.proj_d2') || '/d/c.pdf', 'big.pdf', 'application/pdf', 26214401)$q$, '23514', null, 'a file over 25 MB is refused');
select lives_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, original_name, mime_type, size_bytes)
  values (current_setting('t.proj_d2')::uuid, tests.u('fc'), 'deliverables', current_setting('t.proj_d2') || '/d/v1.pdf', 'brand-sheet.pdf', 'application/pdf', 5000)$q$, 'the freelancer registers a deliverable file');
select set_config('t.dfile1', (select id::text from public.project_files where storage_path = current_setting('t.proj_d2') || '/d/v1.pdf'), false);
-- version 1
select lives_ok($q$select set_config('t.dv1', public.submit_deliverable(current_setting('t.del2')::uuid, 'file', current_setting('t.dfile1')::uuid, null, 'First version')::text, true)$q$, 'the freelancer submits version 1 (a file)');
select is((select version_no from public.deliverable_versions where id = current_setting('t.dv1')::uuid), 1, 'it is version 1');
select throws_ok($q$select public.submit_deliverable(current_setting('t.del2')::uuid, 'link', null, 'https://github.com/org/repo')$q$, '23514', 'not_accepting_submissions', 'no second version while one awaits review');
reset role;
-- outsiders cannot open the version
select tests.act_as('fb');
select throws_ok($q$select public.get_deliverable_version(current_setting('t.dv1')::uuid)$q$, 'P0002', 'not_found', 'a freelancer outside the project cannot open version 1');
select is((select count(*)::int from public.deliverable_versions where id = current_setting('t.dv1')::uuid), 0, 'nor read it directly');
select is((select count(*)::int from public.deliverable_changes), 0, 'nor the change history');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.get_deliverable_version(current_setting('t.dv1')::uuid)$q$, 'P0002', 'not_found', 'another company cannot open it');
select throws_ok($q$select public.review_deliverable(current_setting('t.dv1')::uuid, 'approved')$q$, 'P0002', 'not_found', 'or review it');
reset role;
select tests.act_anon();
select throws_ok($q$select public.get_deliverable_version(current_setting('t.dv1')::uuid)$q$, '42501', null, 'anonymous callers cannot open it');
reset role;
-- review: changes requested
select tests.act_as('cb');
select is(public.get_deliverable_version(current_setting('t.dv1')::uuid) ->> 'can_review', 'true', 'the owning company can review the current version');
select is(public.get_deliverable_version(current_setting('t.dv1')::uuid) #>> '{version,is_current}', 'true', 'and it is marked current');
select throws_ok($q$select public.review_deliverable(current_setting('t.dv1')::uuid, 'changes_requested', '   ')$q$, '23514', null, 'changes need written feedback');
select lives_ok($q$select public.review_deliverable(current_setting('t.dv1')::uuid, 'changes_requested', 'The logo is too small; enlarge it and list the hex colours.')$q$, 'the company requests changes with feedback');
select is((select reviewer_id::text from public.deliverable_reviews where version_id = current_setting('t.dv1')::uuid), tests.u('cb')::text, 'the review records the reviewer');
select is((select decision::text from public.deliverable_reviews where version_id = current_setting('t.dv1')::uuid), 'changes_requested', 'the decision');
select ok((select created_at is not null from public.deliverable_reviews where version_id = current_setting('t.dv1')::uuid), 'and the time');
select is(public.get_deliverable_version(current_setting('t.dv1')::uuid) ->> 'can_review', 'false', 'a reviewed version cannot be reviewed again');
select throws_ok($q$select public.review_deliverable(current_setting('t.dv1')::uuid, 'approved')$q$, '23514', 'stale_version', 'nor approved afterwards');
reset role;
select tests.act_as('fc');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,state}', 'changes_requested', 'the freelancer sees the deliverable needs changes');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,0,review,feedback}', 'The logo is too small; enlarge it and list the hex colours.', 'with the specific feedback');
select ok((select count(*) from public.notifications where recipient_id = tests.u('fc') and type = 'revision_requested') >= 1, 'and was notified');
-- version 2
select lives_ok($q$select set_config('t.dv2', public.submit_deliverable(current_setting('t.del2')::uuid, 'link', null, 'https://www.figma.com/file/brand-sheet', 'Enlarged logo, colours listed')::text, true)$q$, 'the freelancer submits version 2 (a link)');
select is((select version_no from public.deliverable_versions where id = current_setting('t.dv2')::uuid), 2, 'it is version 2, a new row');
select is((select count(*)::int from public.deliverable_versions where deliverable_id = current_setting('t.del2')::uuid), 2, 'version 1 is still there');
select throws_ok($q$select public.submit_deliverable(current_setting('t.del2')::uuid, 'file', current_setting('t.dfile1')::uuid)$q$, '23514', null, 'a file already used by version 1 cannot be reused or replaced');
select throws_ok($q$update public.deliverable_versions set external_url = 'https://github.com/x' where id = current_setting('t.dv2')::uuid$q$, '42501', null, 'versions cannot be edited');
reset role;
select tests.act_as('cb');
select lives_ok($q$select public.review_deliverable(current_setting('t.dv2')::uuid, 'approved', 'Looks right.')$q$, 'the company approves version 2');
select is((select approved_version_id::text from public.deliverables where id = current_setting('t.del2')::uuid), current_setting('t.dv2'), 'version 2 is the approved version');
select is((select state::text from public.deliverables where id = current_setting('t.del2')::uuid), 'approved', 'the deliverable is approved');
select throws_ok($q$select public.update_deliverable(current_setting('t.del2')::uuid, 'Changed after approval', null, null, null, null, null, null, 'too late to change')$q$, '23514', 'deliverable_approved', 'an approved deliverable cannot be changed');
reset role;
-- history: chronological, v1 and its feedback remain, current and approved markers
select tests.act_as('fc');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,0,version_no}', '1', 'history starts with version 1 (chronological)');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,1,version_no}', '2', 'then version 2');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,0,review,decision}', 'changes_requested', 'version 1 keeps its review');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,0,review,feedback}', 'The logo is too small; enlarge it and list the hex colours.', 'and its feedback');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,0,is_approved}', 'false', 'version 1 is not the approved version');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,1,is_approved}', 'true', 'version 2 is');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,1,is_current}', 'true', 'and current');
select is(public.list_project_deliverables(current_setting('t.proj_d2')::uuid) #>> '{1,versions,1,review,reviewer}', 'Demo Company B (test)', 'the reviewer is named');
select is(public.get_deliverable_version(current_setting('t.dv1')::uuid) #>> '{version,review,feedback}', 'The logo is too small; enlarge it and list the hex colours.', 'version 1 can still be opened with its feedback');
select throws_ok($q$select public.submit_deliverable(current_setting('t.del2')::uuid, 'link', null, 'https://github.com/org/repo')$q$, '23514', 'not_accepting_submissions', 'an approved deliverable accepts no more versions');
select ok((select count(*) from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'deliverable_submitted' and summary like '%Brand sheet%') = 2, 'both submissions are in the activity history');
select ok(exists (select 1 from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'revision_requested' and summary like 'Changes requested on version 1'), 'the revision request is');
select ok(exists (select 1 from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'deliverable_approved' and summary = 'Version 2 approved'), 'and the approval');
select ok(exists (select 1 from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'deliverable_changed'), 'and the change to the agreed deliverable');
reset role;
select ok(not has_function_privilege('anon', 'public.get_deliverable_version(uuid)', 'EXECUTE') and not has_function_privilege('anon', 'public.update_deliverable(uuid,text,text,text,text,date,uuid,uuid,text)', 'EXECUTE'), 'anon cannot execute the new deliverable functions');

-- ---- 19. Project discussion and the activity feed ------------------------------------------------------------------------------
select set_config('t.act_before', (select count(*)::text from public.project_activity where project_id = current_setting('t.proj_d2')::uuid), false);
select tests.act_as('cb');
select lives_ok($q$select set_config('t.m1', public.send_project_message(current_setting('t.proj_d2')::uuid, '  Hello, welcome to the project (test)  ', null, null, '90000000-0000-4000-8000-000000000001')::text, true)$q$, 'the owning company sends a message');
select is(public.send_project_message(current_setting('t.proj_d2')::uuid, 'Hello, welcome to the project (test)', null, null, '90000000-0000-4000-8000-000000000001')::text, current_setting('t.m1'), 'a retry of the same send returns the same message');
select is((select count(*)::int from public.project_messages where client_id = '90000000-0000-4000-8000-000000000001'), 1, 'and posts no duplicate');
select is((select body from public.project_messages where id = current_setting('t.m1')::uuid), 'Hello, welcome to the project (test)', 'the text is stored trimmed, as plain text');
select throws_ok($q$select public.send_project_message(current_setting('t.proj_d2')::uuid, '   ')$q$, '22023', 'invalid_message', 'an empty message is refused');
select throws_ok($q$select public.send_project_message(current_setting('t.proj_d2')::uuid, repeat('x', 2001))$q$, '22023', 'invalid_message', 'and an over-long one');
select throws_ok(format($q$select public.send_project_message(%L, 'wrong project task', %L)$q$, current_setting('t.proj_d2'), current_setting('t.task_a')), 'P0002', 'not_found', 'a message cannot be attached to another projects task');
reset role;
select tests.act_as('fc');
select lives_ok($q$select set_config('t.m2', public.send_project_message(current_setting('t.proj_d2')::uuid, 'Thanks, I will start today', null, null, null)::text, true)$q$, 'the hired freelancer replies');
select lives_ok($q$select set_config('t.m3', public.send_project_message(current_setting('t.proj_d2')::uuid, 'Question about this task', current_setting('t.task1')::uuid, null, null)::text, true)$q$, 'and comments on a task');
select lives_ok($q$select public.send_project_message(current_setting('t.proj_d2')::uuid, 'Link to the brief is in the file', null, current_setting('t.del2')::uuid, null)$q$, 'and on a deliverable');
reset role;
select ok((select count(*) from public.notifications where recipient_id = tests.u('cb') and type = 'project_message' and entity_type = 'project') = 1, 'the company gets one message notification (collapsed per 10 minutes)');
select ok((select bool_and(body not like '%Thanks%' and body not like '%Question%') from public.notifications where type = 'project_message'), 'notifications never carry message text');
select tests.act_as('fc');
select is(public.list_project_messages(current_setting('t.proj_d2')::uuid) #>> '{items,0,body}', 'Link to the brief is in the file', 'the list is newest first');
select is(public.list_project_messages(current_setting('t.proj_d2')::uuid) #>> '{items,0,deliverable,title}', 'Brand sheet v2 (test)', 'with the deliverable it belongs to');
select is(public.list_project_messages(current_setting('t.proj_d2')::uuid, current_setting('t.task1')::uuid) #>> '{items,0,task,title}', 'Task one (test)', 'a task thread shows its own comments');
select is(jsonb_array_length(public.list_project_messages(current_setting('t.proj_d2')::uuid, current_setting('t.task1')::uuid) -> 'items'), 2, 'including the one added through the task comment function earlier');
select is(public.list_project_messages(current_setting('t.proj_d2')::uuid) #>> '{items,0,is_me}', 'true', 'is_me marks the callers own messages');
select is(public.list_project_messages(current_setting('t.proj_d2')::uuid) #>> '{items,3,author}', 'Demo Company B (test)', 'and the company is named for its messages');
-- pagination (keyset)
select is(jsonb_array_length(public.list_project_messages(current_setting('t.proj_d2')::uuid, null, null, null, null, 2) -> 'items'), 2, 'a page is capped at the requested size');
select is(public.list_project_messages(current_setting('t.proj_d2')::uuid, null, null, null, null, 2) ->> 'has_more', 'true', 'and says there is more');
select is(public.list_project_messages(current_setting('t.proj_d2')::uuid, null, null,
  (select (public.list_project_messages(current_setting('t.proj_d2')::uuid, null, null, null, null, 2) #>> '{items,1,at}')::timestamptz),
  (select (public.list_project_messages(current_setting('t.proj_d2')::uuid, null, null, null, null, 2) #>> '{items,1,id}')::uuid), 50) ->> 'has_more', 'false', 'the next page starts after the cursor and reaches the end');
-- edit and delete: own messages only
select lives_ok($q$select public.edit_project_message(current_setting('t.m2')::uuid, 'Thanks, I will start tomorrow')$q$, 'the author edits their message');
select isnt((select edited_at from public.project_messages where id = current_setting('t.m2')::uuid), null, 'and it is stamped as edited');
select is((select x ->> 'body' from jsonb_array_elements(public.list_project_messages(current_setting('t.proj_d2')::uuid) -> 'items') x where x ->> 'id' = current_setting('t.m2')), 'Thanks, I will start tomorrow', 'the list shows the new text');
select throws_ok($q$select public.edit_project_message(current_setting('t.m1')::uuid, 'I am editing the companys message')$q$, 'P0002', 'not_found', 'nobody edits someone elses message');
select throws_ok($q$select public.delete_project_message(current_setting('t.m1')::uuid)$q$, 'P0002', 'not_found', 'or deletes it');
select lives_ok($q$select public.delete_project_message(current_setting('t.m3')::uuid)$q$, 'the author deletes their message');
select is((select x ->> 'deleted' from jsonb_array_elements(public.list_project_messages(current_setting('t.proj_d2')::uuid) -> 'items') x where x ->> 'id' = current_setting('t.m3')), 'true', 'it stays in the list as a deleted placeholder');
select is((select x ->> 'body' from jsonb_array_elements(public.list_project_messages(current_setting('t.proj_d2')::uuid) -> 'items') x where x ->> 'id' = current_setting('t.m3')), null, 'without its text');
select throws_ok($q$select public.edit_project_message(current_setting('t.m3')::uuid, 'revive')$q$, 'P0002', 'not_found', 'a deleted message cannot be edited back');
-- the client cannot forge activity or message identity
select throws_ok($q$insert into public.project_activity (project_id, actor_id, action, summary) values (current_setting('t.proj_d2')::uuid, tests.u('cb'), 'task_created', 'Forged event')$q$, '42501', null, 'a client cannot insert activity');
select throws_ok($q$update public.project_activity set summary = 'rewritten'$q$, '42501', null, 'or edit it');
select throws_ok($q$delete from public.project_activity$q$, '42501', null, 'or delete it');
select throws_ok($q$select public.log_activity(current_setting('t.proj_d2')::uuid, 'task_created', 'task', null, 'Forged')$q$, '42501', null, 'the logging function is not callable by clients');
reset role;
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid), current_setting('t.act_before')::int, 'sending, editing and deleting messages added no activity (nothing a client types can create an event)');
-- outsiders
select tests.act_as('fb');
select throws_ok($q$select public.list_project_messages(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'a freelancer who was not hired cannot read the discussion');
select throws_ok($q$select public.send_project_message(current_setting('t.proj_d2')::uuid, 'let me in')$q$, 'P0002', 'not_found', 'or post to it');
select throws_ok($q$select public.edit_project_message(current_setting('t.m1')::uuid, 'x')$q$, 'P0002', 'not_found', 'or edit');
select throws_ok($q$select public.delete_project_message(current_setting('t.m2')::uuid)$q$, 'P0002', 'not_found', 'or delete');
select is((select count(*)::int from public.project_messages), 0, 'and direct reads return no messages');
select throws_ok($q$insert into public.project_messages (project_id, author_id, body) values (current_setting('t.proj_d2')::uuid, tests.u('fb'), 'direct post')$q$, '42501', null, 'a direct insert is refused');
select throws_ok($q$select public.list_project_activity(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'and the activity feed is not readable');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.list_project_messages(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'another company cannot read the discussion');
select throws_ok($q$select public.send_project_message(current_setting('t.proj_d2')::uuid, 'hello')$q$, 'P0002', 'not_found', 'or post');
select is((select count(*)::int from public.project_messages where project_id = current_setting('t.proj_d2')::uuid), 0, 'directly either');
reset role;
select tests.act_as('fa');
select throws_ok($q$select public.list_project_messages(current_setting('t.proj_d2')::uuid)$q$, 'P0002', 'not_found', 'a freelancer of a different project cannot read it');
reset role;
select tests.act_anon();
select throws_ok($q$select public.list_project_messages(current_setting('t.proj_d2')::uuid)$q$, '42501', null, 'anonymous callers cannot read it');
select throws_ok($q$select public.send_project_message(current_setting('t.proj_d2')::uuid, 'hi')$q$, '42501', null, 'or post');
reset role;
-- the feed matches the real rows
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'task_created'), (select count(*)::int from public.project_tasks where project_id = current_setting('t.proj_d2')::uuid), 'one task_created event per task row');
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'milestone_created'), (select count(*)::int from public.project_milestones where project_id = current_setting('t.proj_d2')::uuid), 'one milestone_created event per milestone');
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'deliverable_created'), (select count(*)::int from public.deliverables where project_id = current_setting('t.proj_d2')::uuid), 'one deliverable_created event per deliverable');
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'deliverable_submitted'), (select count(*)::int from public.deliverable_versions v join public.deliverables d on d.id = v.deliverable_id where d.project_id = current_setting('t.proj_d2')::uuid), 'one deliverable_submitted event per version');
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'deliverable_approved'), (select count(*)::int from public.deliverable_reviews r join public.deliverable_versions v on v.id = r.version_id join public.deliverables d on d.id = v.deliverable_id where d.project_id = current_setting('t.proj_d2')::uuid and r.decision = 'approved'), 'one approval event per approval');
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'revision_requested'), (select count(*)::int from public.deliverable_reviews r join public.deliverable_versions v on v.id = r.version_id join public.deliverables d on d.id = v.deliverable_id where d.project_id = current_setting('t.proj_d2')::uuid and r.decision = 'changes_requested'), 'one revision event per change request');
select is((select count(*)::int from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and action = 'file_uploaded'), (select count(*)::int from public.project_files where project_id = current_setting('t.proj_d2')::uuid), 'one file_uploaded event per file row');
select ok(not exists (select 1 from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and (summary ~* 'https?://' or summary ~* '[0-9]{10}' or summary ~* 'token')), 'no URLs, long numbers or tokens appear in activity summaries');
select ok(not exists (select 1 from public.project_activity where project_id = current_setting('t.proj_d2')::uuid and (action is null or created_at is null or entity_type is null and action <> 'project_created')), 'every event has an action and a time, and an entity reference');
select tests.act_as('fc');
select isnt(public.list_project_activity(current_setting('t.proj_d2')::uuid) #>> '{items,0,entity_type}', null, 'the feed returns the entity type for each event');
select isnt(public.list_project_activity(current_setting('t.proj_d2')::uuid) #>> '{items,0,actor}', null, 'and the actor');
reset role;

-- ---- 20. Notification centre: recipients, preferences, reminders, read state, privacy ---------------------------------------------
-- recipients of real events (checked as the server, over every row)
select is((select count(distinct recipient_id)::int from public.notifications where type = 'application_status_changed' and entity_id = current_setting('t.app_d2')::uuid), 1, 'an application status change notifies exactly one person');
select is((select recipient_id::text from public.notifications where type = 'application_status_changed' and entity_id = current_setting('t.app_d2')::uuid limit 1), tests.u('fc')::text, 'the freelancer who applied');
select is((select count(*)::int from public.notifications where type = 'application_status_changed' and entity_id = current_setting('t.app_d2')::uuid and recipient_id <> tests.u('fc')), 0, 'and nobody else (not the company, not other freelancers)');
select is((select count(distinct recipient_id)::int from public.notifications where type = 'new_application' and entity_id = current_setting('t.app_d2')::uuid), 1, 'a new application notifies exactly one person');
select is((select recipient_id::text from public.notifications where type = 'new_application' and entity_id = current_setting('t.app_d2')::uuid), tests.u('cb')::text, 'the owner of the job (company B), not company A or any freelancer');
select is((select count(*)::int from public.notifications where dedupe_key = 'new_application:' || current_setting('t.app_d2')), 1, 'and only once');
select ok((select bool_and(recipient_id in (tests.u('cb'), tests.u('fc'))) from public.notifications where entity_type in ('project', 'task', 'milestone', 'deliverable') and entity_id in (
  select id from public.projects where id = current_setting('t.proj_d2')::uuid
  union select id from public.project_tasks where project_id = current_setting('t.proj_d2')::uuid
  union select id from public.project_milestones where project_id = current_setting('t.proj_d2')::uuid
  union select id from public.deliverables where project_id = current_setting('t.proj_d2')::uuid)), 'every project, task, milestone and deliverable notification went to a project participant');
select ok((select count(*) from public.notifications where entity_type = 'deliverable' and entity_id = current_setting('t.del2')::uuid and recipient_id not in (tests.u('cb'), tests.u('fc'))) = 0, 'never to an outsider');

-- reminders: only the owning company, once, and only when the scheduler function runs
select set_config('t.rem_a', tests.mk_job('REM job A (test)', (select id from public.companies where owner_id = tests.u('ca')), 'it', 0, 'fresher', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Pune', false, interval '1 day', '{}')::text, false);
select set_config('t.rem_b', tests.mk_job('REM job B (test)', (select id from public.companies where owner_id = tests.u('cb')), 'it', 0, 'fresher', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Pune', false, interval '1 day', '{}')::text, false);
select set_config('t.rem_c', tests.mk_job('REM job C (test)', (select id from public.companies where owner_id = tests.u('ca')), 'it', 0, 'fresher', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Pune', false, interval '1 day', '{}')::text, false);
update public.jobs set deadline_at = now() + interval '20 hours' where id = current_setting('t.rem_a')::uuid;
update public.jobs set deadline_at = now() + interval '30 hours' where id = current_setting('t.rem_b')::uuid;
select is((public.process_notification_reminders() ->> 'job_deadlines')::int, 2, 'the reminder function finds the two open jobs closing within 48 hours');
select is((select count(*)::int from public.notifications where type = 'job_deadline_approaching'), 2, 'and creates one reminder each');
select is((select recipient_id::text from public.notifications where type = 'job_deadline_approaching' and entity_id = current_setting('t.rem_a')::uuid), tests.u('ca')::text, 'job A: the company that owns it');
select is((select recipient_id::text from public.notifications where type = 'job_deadline_approaching' and entity_id = current_setting('t.rem_b')::uuid), tests.u('cb')::text, 'job B: its own owner, not company A');
select is((select count(*)::int from public.notifications n where n.type = 'job_deadline_approaching' and n.recipient_id in (tests.u('fa'), tests.u('fb'), tests.u('fc'), tests.u('fd'))), 0, 'no freelancer gets a company deadline reminder');
select is((select count(*)::int from public.notifications where type = 'job_deadline_approaching' and entity_id = current_setting('t.rem_c')::uuid), 0, 'and no reminder for a job that is not close to its deadline');
select lives_ok($q$select public.process_notification_reminders()$q$, 'running the function again is safe');
select is((select count(*)::int from public.notifications where type = 'job_deadline_approaching'), 2, 'it creates no duplicate (idempotent)');
update public.project_tasks set due_date = current_date where id = current_setting('t.task1')::uuid;
select is((public.process_notification_reminders() ->> 'tasks_due_soon')::int >= 1, true, 'a task due today produces a due-soon reminder');
select is((select recipient_id::text from public.notifications where type::text = 'task_due_soon' and entity_id = current_setting('t.task1')::uuid), tests.u('fc')::text, 'for its assignee only');
update public.project_tasks set due_date = current_date - 2 where id = current_setting('t.task1')::uuid;
select is((public.process_notification_reminders() ->> 'tasks_overdue')::int >= 1, true, 'an overdue open task produces an overdue reminder');
select is((select count(*)::int from public.notifications where type = 'task_overdue' and entity_id = current_setting('t.task1')::uuid), 1, 'once');
select lives_ok($q$select public.process_notification_reminders()$q$, 'again');
select is((select count(*)::int from public.notifications where type = 'task_overdue' and entity_id = current_setting('t.task1')::uuid), 1, 'still once');
select tests.act_as('fc');
select throws_ok($q$select public.process_notification_reminders()$q$, '42501', null, 'users cannot run the reminder function');
reset role;
select tests.act_anon();
select throws_ok($q$select public.process_notification_reminders()$q$, '42501', null, 'neither can anonymous callers');
select throws_ok($q$select public.list_my_notifications()$q$, '42501', null, 'or read notifications');
reset role;

-- preferences: unwanted categories are never created
select tests.act_as('fc');
select is(public.get_notification_preferences() ->> 'tasks', 'true', 'every category is on by default');
select lives_ok($q$select public.set_notification_preference('tasks', false)$q$, 'a user switches a category off');
select is(public.get_notification_preferences() ->> 'tasks', 'false', 'and the choice is stored');
select throws_ok($q$select public.set_notification_preference('everything', false)$q$, '22023', 'invalid_notification_preference', 'unknown categories are refused');
select throws_ok($q$update public.user_preferences set notification_prefs = '{"tasks": "no"}' where user_id = tests.u('fc')$q$, '22023', null, 'and so are non-boolean values written directly');
reset role;
select set_config('t.fc_tasks_before', (select count(*)::text from public.notifications where recipient_id = tests.u('fc') and type = 'task_due_changed'), false);
select tests.act_as('cb');
update public.project_tasks set due_date = current_date + 11 where id = current_setting('t.task1')::uuid;
reset role;
select is((select count(*)::int from public.notifications where recipient_id = tests.u('fc') and type = 'task_due_changed'), current_setting('t.fc_tasks_before')::int, 'with Tasks switched off no due-date notification is created');
select tests.act_as('fc');
select lives_ok($q$select public.set_notification_preference('tasks', true)$q$, 'switching it back on');
reset role;
select tests.act_as('cb');
update public.project_tasks set due_date = current_date + 12 where id = current_setting('t.task1')::uuid;
reset role;
select is((select count(*)::int from public.notifications where recipient_id = tests.u('fc') and type = 'task_due_changed'), current_setting('t.fc_tasks_before')::int + 1, 'new events are created again');
select tests.act_as('fc');
select lives_ok($q$select public.set_notification_preference('deadline_reminders', false)$q$, 'reminders can be switched off too');
reset role;
update public.project_tasks set due_date = current_date - 5 where id = current_setting('t.task1')::uuid;
select lives_ok($q$select public.process_notification_reminders()$q$, 'the reminder function respects the preference');
select is((select count(*)::int from public.notifications where type = 'task_overdue' and entity_id = current_setting('t.task1')::uuid), 1, 'no new overdue reminder for the person who switched them off');

-- reading, read state, privacy
select tests.act_as('fc');
select ok((public.list_my_notifications() ->> 'unread_count')::int >= 3, 'the freelancer has unread notifications');
select ok(public.list_my_notifications() #>> '{items,0,title}' is not null and public.list_my_notifications() #>> '{items,0,at}' is not null and public.list_my_notifications() #>> '{items,0,type}' is not null, 'each has a type, title and time');
select is(public.list_my_notifications() #>> '{items,0,read_at}', null, 'and no read time yet');
select set_config('t.n1', public.list_my_notifications() #>> '{items,0,id}', true);
select lives_ok($q$select public.mark_notification_read(current_setting('t.n1')::uuid)$q$, 'one notification is marked read');
select isnt((select read_at from public.notifications where id = current_setting('t.n1')::uuid), null, 'and the read time is stored');
select set_config('t.n1_at', (select read_at::text from public.notifications where id = current_setting('t.n1')::uuid), true);
select lives_ok($q$select public.mark_notification_read(current_setting('t.n1')::uuid)$q$, 'marking it again is harmless');
select is((select read_at::text from public.notifications where id = current_setting('t.n1')::uuid), current_setting('t.n1_at'), 'and keeps the first read time');
select is(jsonb_array_length(public.list_my_notifications(true) -> 'items') < jsonb_array_length(public.list_my_notifications(false) -> 'items'), true, 'the unread filter hides it');
select ok((public.mark_all_notifications_read()) >= 1, 'mark all read returns how many it changed');
select is((public.list_my_notifications() ->> 'unread_count')::int, 0, 'nothing is unread afterwards');
select is(public.unread_notification_count(), 0, 'the badge count agrees');
select is((public.mark_all_notifications_read()), 0, 'repeating it changes nothing');
reset role;
select is((select count(*)::int from public.notifications where recipient_id = tests.u('cb') and read_at is not null), 0, 'and it did not touch anyone elses notifications');
select tests.act_as('fb');
select is((select count(*)::int from public.notifications where recipient_id <> tests.u('fb')), 0, 'a user cannot query another users notifications directly');
select is((select count(*)::int from jsonb_array_elements(public.list_my_notifications() -> 'items') i where i ->> 'id' in (select id::text from public.notifications where recipient_id = tests.u('fc'))), 0, 'nor through the centre');
select throws_ok(format($q$select public.mark_notification_read(%L)$q$, current_setting('t.n1')), 'P0002', 'not_found', 'nor mark theirs as read');
select is((select count(*)::int from public.notifications where recipient_id = tests.u('fc') and read_at is null), 0, 'a direct update cannot reach another users rows either');
update public.notifications set read_at = null where recipient_id = tests.u('fc');
reset role;
select is((select count(*)::int from public.notifications where recipient_id = tests.u('fc') and read_at is null), 0, 'FCs read state was not changed by FB');
-- content the recipient may not access is hidden
insert into public.notifications (recipient_id, type, title, body, route, entity_type, entity_id, dedupe_key)
values (tests.u('fb'), 'project_message', 'Secret title (test)', 'Secret body (test)', '/projects/' || current_setting('t.proj_d2') || '/discussion', 'project', current_setting('t.proj_d2')::uuid, 'privacy-test-1'),
       (tests.u('fc'), 'project_message', 'Visible title (test)', 'Visible body (test)', '/projects/' || current_setting('t.proj_d2') || '/discussion', 'project', current_setting('t.proj_d2')::uuid, 'privacy-test-2');
select tests.act_as('fb');
select is((select count(*)::int from public.notifications where title = 'Secret title (test)'), 0, 'a notification about a project the recipient is not in is not readable even directly');
select is((select count(*)::int from jsonb_array_elements(public.list_my_notifications() -> 'items') i where i ->> 'available' = 'false' and i ->> 'title' = 'Update no longer available'), 1, 'the centre shows exactly one neutral placeholder for it');
select is((select count(*)::int from jsonb_array_elements(public.list_my_notifications() -> 'items') i where i ->> 'available' = 'false' and i ->> 'route' is not null), 0, 'with no route to open');
select is((select count(*)::int from jsonb_array_elements(public.list_my_notifications() -> 'items') i where i ->> 'available' = 'false' and i ->> 'body' = 'This update is about something you can no longer open.'), 1, 'and a neutral body');
select ok(public.list_my_notifications()::text not like '%Secret%', 'the secret title and body never appear');
reset role;
select tests.act_as('fc');
select ok(exists (select 1 from jsonb_array_elements(public.list_my_notifications() -> 'items') i where i ->> 'title' = 'Visible title (test)' and i ->> 'route' = '/projects/' || current_setting('t.proj_d2') || '/discussion'), 'the same kind of notification is shown, with its route, to a participant');
reset role;
-- previews carry no sensitive data and every category maps to a switch
select ok(not exists (select 1 from public.notifications where (title || ' ' || body) ~* '(https?://|@[a-z0-9-]+\.|[0-9]{10,}|signed.?url|token|password)' and dedupe_key not like 'privacy-test-%'), 'no URLs, e-mail addresses, long numbers or tokens appear in any notification');
select ok(not exists (select 1 from public.notifications where public.notification_category(type) = 'other'), 'every notification type belongs to a switchable category');
select ok(not has_function_privilege('authenticated', 'public.notify(uuid,public.notification_type,text,text,text,text,uuid,text)', 'EXECUTE'), 'clients cannot create notifications or pick a recipient');
select tests.act_as('fa');
select throws_ok($q$insert into public.notifications (recipient_id, type, title, body, dedupe_key) values (tests.u('fa'), 'new_application', 't', 'b', 'forged')$q$, '42501', null, 'a direct insert by a client is refused');
reset role;

-- ---- 21. Trust and moderation: reports, moderator queue, history ---------------------------------------------------------------
select set_config('t.co_b', (select id::text from public.companies where owner_id = tests.u('cb')), false);
select set_config('t.co_a', (select id::text from public.companies where owner_id = tests.u('ca')), false);
-- a freelancer reports a job
select tests.act_as('fb');
select lives_ok($q$select set_config('t.rp1', (public.report_job(current_setting('t.rem_c')::uuid, 'unpaid_production_work', 'They asked for a free sample logo before any contract'))::text, true)$q$, 'a freelancer reports a job');
select ok((select current_setting('t.rp1')::jsonb ->> 'reference') ~ '^RPT-[0-9A-F]{8}$', 'and gets a neutral reference');
select is((select count(*)::int from public.reports where reporter_id = tests.u('fb')), 1, 'the report is stored for the reporter');
select is(public.list_my_reports() #>> '{0,status}', 'received', 'the reporter sees a neutral status');
select is(public.list_my_reports() #>> '{0,target}', 'Job: REM job C (test)', 'and what they reported');
select ok(public.list_my_reports()::text !~* '(rationale|outcome|moderator)', 'without any moderator detail');
select throws_ok($q$select public.report_job(current_setting('t.rem_c')::uuid, 'other')$q$, '23505', 'already_reported', 'repeating it while it is open is refused');
select throws_ok($q$select public.report_job(current_setting('t.rem_c')::uuid, 'misrepresented_profile_or_work')$q$, '22023', 'invalid_category', 'a profile category does not apply to a job');
select throws_ok($q$select public.report_job(current_setting('t.rem_c')::uuid, 'made_up')$q$, '22023', 'invalid_category', 'unknown categories are refused');
select lives_ok(format($q$select public.report_company(%L, 'off_platform_pressure', 'Asked me to take the work to a private chat')$q$, current_setting('t.co_b')), 'a freelancer reports a company they can see');
select set_config('t.rp_co', (select id::text from public.reports where reporter_id = tests.u('fb') and target_type = 'user'), true);
select throws_ok(format($q$select public.report_company(%L, 'other')$q$, current_setting('t.co_b')), '23505', 'already_reported', 'again is a duplicate');
select throws_ok($q$select public.report_project_party(current_setting('t.proj_d2')::uuid, 'other')$q$, 'P0002', 'not_found', 'a freelancer cannot report the party of a project they are not in');
select throws_ok($q$select public.report_applicant(current_setting('t.app_d2')::uuid, 'other')$q$, '42501', 'only_companies_can_report_applicants', 'only a company can report an applicant');
reset role;
-- a company reports a user (its own applicant) and a project party reports the other side
select tests.act_as('cb');
select lives_ok($q$select set_config('t.rp2', (public.report_applicant(current_setting('t.app_d2')::uuid, 'misrepresented_profile_or_work', 'The portfolio looks copied'))::text, true)$q$, 'a company reports one of its applicants');
select is((select target_type from public.reports where id = (current_setting('t.rp2')::jsonb ->> 'id')::uuid), 'user', 'as a user report');
select is((select target_user_id::text from public.reports where id = (current_setting('t.rp2')::jsonb ->> 'id')::uuid), tests.u('fc')::text, 'about the freelancer named by the application, not a client-sent id');
select throws_ok($q$select public.report_applicant(current_setting('t.app_d2')::uuid, 'other')$q$, '23505', 'already_reported', 'a repeat while open is refused');
select throws_ok($q$select public.report_applicant(current_setting('t.app_fa')::uuid, 'other')$q$, 'P0002', 'not_found', 'a company cannot report someone who did not apply to its jobs');
select throws_ok($q$select public.report_project_party(current_setting('t.proj_d2')::uuid, 'harassment_abuse_inappropriate')$q$, '23505', 'already_reported', 'a project-party report about someone already reported is a duplicate');
select throws_ok($q$select public.report_job(current_setting('t.rem_c')::uuid, 'other')$q$, '42501', 'only_freelancers_can_report', 'companies do not report jobs');
reset role;
-- the reported side sees nothing
select tests.act_as('fc');
select lives_ok($q$select public.report_project_party(current_setting('t.proj_d2')::uuid, 'harassment_abuse_inappropriate')$q$, 'a project party reports the other party (here the freelancer reports the company through the shared project)');
select is((select count(*)::int from public.reports where target_user_id = tests.u('fc')), 0, 'the reported freelancer cannot read reports about them');
select is((select count(*)::int from public.reports where reporter_id <> tests.u('fc')), 0, 'or anyone elses');
select is((select count(*)::int from jsonb_array_elements(public.list_my_reports()) x where x ->> 'target' like '%fc%'), 0, 'their own report list never contains reports about them');
select throws_ok($q$select public.get_report((select id from public.reports limit 1))$q$, 'P0002', 'not_found', 'report details are not available to them');
select is((select count(*)::int from public.report_actions), 0, 'nor the moderation history');
reset role;
select tests.act_as('ca');
select is((select count(*)::int from public.reports where job_id = current_setting('t.rem_c')::uuid), 0, 'the company whose job was reported cannot read the reports about it');
select is((select count(*)::int from public.reports where reporter_id <> tests.u('ca')), 0, 'only its own reports');
reset role;
-- reports grant no access to private data
select tests.act_as('adm');
select is((select count(*)::int from public.freelancer_private), 0, 'moderators cannot read private freelancer data through a report');
select is((select count(*)::int from public.cv_versions), 0, 'or CVs');
select ok(public.get_report((select id from public.reports where id = (current_setting('t.rp2')::jsonb ->> 'id')::uuid))::text !~* '(\+91|@|\yphone\y|\yemail\y|\ypan\y|\ygstin\y|\ycv\y)', 'the report detail carries no contact data, PAN, GSTIN or CV reference');
reset role;
-- rate limit
select count(tests.mk_job('RL job ' || i || ' (test)', (select id from public.companies where owner_id = tests.u('ca')), 'it', 0, 'fresher', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Pune', false, interval '1 day', '{}')) from generate_series(1, 12) i;
select tests.act_as('fd');
select ok((select count(*) from public.jobs where state = 'open' and deadline_at > now()) >= 12, 'enough open jobs exist for the limit check');
select is((select count(*)::int from (select public.report_job(id, 'other') from public.jobs where state = 'open' and deadline_at > now() order by id limit 10) x), 10, 'ten reports are accepted in a day');
select throws_ok($q$select public.report_job((select id from public.jobs where state = 'open' and deadline_at > now() order by id desc limit 1), 'other')$q$, '54000', 'report_limit', 'the eleventh is refused (no report spam)');
reset role;
-- ordinary users cannot reach moderation
select tests.act_as('fa');
select throws_ok($q$select public.list_reports()$q$, 'P0002', 'not_found', 'a freelancer cannot open the moderation queue');
select throws_ok($q$select public.get_report((select id from public.reports limit 1))$q$, 'P0002', 'not_found', 'or a report');
select throws_ok($q$select public.moderator_start_review((select id from public.reports limit 1))$q$, 'P0002', 'not_found', 'or start a review');
reset role;
select tests.act_as('ca');
select throws_ok($q$select public.list_reports()$q$, 'P0002', 'not_found', 'a company cannot open the moderation queue');
select throws_ok($q$select public.moderator_resolve_report((select id from public.reports limit 1), 'dismissed', null, 'I would like this gone please')$q$, 'P0002', 'not_found', 'or resolve a report');
reset role;
select tests.act_anon();
select throws_ok($q$select public.list_reports()$q$, '42501', null, 'anonymous callers cannot reach it');
select throws_ok($q$select public.report_job(current_setting('t.rem_c')::uuid, 'other')$q$, '42501', null, 'or report');
reset role;
-- the moderator workflow
select tests.act_as('adm');
select ok((public.list_reports() #>> '{counts,open}')::int >= 4, 'the moderator sees the open reports');
select ok(public.list_reports('open') #>> '{items,0,reference}' ~ '^RPT-', 'each row has a reference');
select ok(public.list_reports('open') #>> '{items,0,created_at}' is not null and public.list_reports('open') #>> '{items,0,category}' is not null and public.list_reports('open') #>> '{items,0,target}' is not null, 'a target, a category and a time');
select throws_ok($q$select public.list_reports('weird')$q$, '22023', 'invalid_state', 'an unknown state filter is refused');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{reporter,role}', 'freelancer', 'moderators can see who reported');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{target,label}', 'REM job C (test)', 'and what was reported');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{report,state}', 'open', 'the state starts as Open');
select throws_ok($q$select public.moderator_resolve_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid, 'actioned', 'escalated_to_team', 'Needs review by the team lead')$q$, '23514', 'invalid_transition', 'an action needs a review first');
select lives_ok($q$select public.moderator_start_review((current_setting('t.rp1')::jsonb ->> 'id')::uuid)$q$, 'the moderator starts a review');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{report,state}', 'reviewing', 'the state is Reviewing');
select throws_ok($q$select public.moderator_start_review((current_setting('t.rp1')::jsonb ->> 'id')::uuid)$q$, '23514', 'invalid_transition', 'a review cannot be started twice');
select throws_ok($q$select public.moderator_add_note((current_setting('t.rp1')::jsonb ->> 'id')::uuid, 'no')$q$, '22023', 'note_required', 'a note needs content');
select lives_ok($q$select public.moderator_add_note((current_setting('t.rp1')::jsonb ->> 'id')::uuid, 'Checked the job text and pay terms against the report.')$q$, 'an internal note is recorded');
select throws_ok($q$select public.moderator_resolve_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid, 'actioned', 'escalated_to_team', 'short')$q$, '22023', 'rationale_required', 'a rationale is required');
select throws_ok($q$select public.moderator_resolve_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid, 'actioned', 'delete_account', 'A long enough rationale here')$q$, '22023', 'outcome_required', 'only the recorded outcomes are allowed (no account deletion or suspension)');
select lives_ok($q$select public.moderator_resolve_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid, 'actioned', 'closure_recommended', 'Unpaid production work requested; recommending the team review the job.')$q$, 'the moderator records an action with a rationale');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{report,state}', 'actioned', 'the state is Actioned');
select ok(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{report,reviewed_at}' is not null, 'with a review time');
select is(jsonb_array_length(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) -> 'history'), 3, 'the history keeps all three steps');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{history,0,action}', 'review_started', 'in order');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{history,2,outcome}', 'closure_recommended', 'with the outcome');
select is(public.get_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid) #>> '{history,2,moderator}', (select display_name from public.profiles where id = tests.u('adm')), 'and who recorded it');
select throws_ok($q$select public.moderator_resolve_report((current_setting('t.rp1')::jsonb ->> 'id')::uuid, 'dismissed', null, 'Trying to change my mind later')$q$, '23514', 'invalid_transition', 'a resolved report cannot be resolved again');
select lives_ok($q$select public.moderator_resolve_report((current_setting('t.rp2')::jsonb ->> 'id')::uuid, 'dismissed', null, 'The portfolio is the freelancers own work; nothing to act on.')$q$, 'another report is dismissed with a rationale');
select is(public.get_report((current_setting('t.rp2')::jsonb ->> 'id')::uuid) #>> '{report,state}', 'dismissed', 'the state is Dismissed');
select is(public.get_report((current_setting('t.rp2')::jsonb ->> 'id')::uuid) #>> '{history,0,outcome}', 'no_violation_found', 'with the no-violation outcome');
select is((public.list_reports() #>> '{counts,actioned}')::int, 1, 'the queue counts follow');
select throws_ok($q$update public.reports set state = 'dismissed'$q$, '42501', null, 'a moderator has no direct write access to reports');
select throws_ok($q$insert into public.report_actions (report_id, moderator_id, action) values ((select id from public.reports limit 1), tests.u('adm'), 'note')$q$, '42501', null, 'or to the history');
reset role;
select throws_ok($q$update public.reports set category = 'other' where reference is not null$q$, '42501', 'cannot be edited', 'a report cannot be rewritten even by a server session');
select throws_ok($q$delete from public.report_actions$q$, '42501', 'append-only', 'and the history cannot be deleted');
-- recorded, and nothing was enforced
select is((select count(*)::int from public.audit_events where action = 'report_actioned' and entity_id = (current_setting('t.rp1')::jsonb ->> 'id')::uuid), 1, 'the action is in the audit trail');
select is((select count(*)::int from public.audit_events where action in ('report_review_started', 'report_dismissed', 'report_note_added', 'report_submitted') and (meta <> '{}'::jsonb)), 0, 'audit events carry no report text');
select is((select state::text from public.jobs where id = current_setting('t.rem_c')::uuid), 'open', 'recording a closure recommendation did not close the job');
select is((select account_state::text from public.profiles where id = tests.u('fc')), 'active', 'and reporting a user did not suspend them');
-- the reporter sees only a neutral outcome
select tests.act_as('fb');
select is(public.list_my_reports() #>> '{1,status}', 'reviewed', 'the reporter sees "reviewed" once handled');
select ok(public.list_my_reports()::text !~* '(closure|escalated|recommend|rationale)', 'and none of the moderators reasoning');
reset role;
select ok(not has_function_privilege('anon', 'public.report_company(uuid,text,text)', 'EXECUTE') and not has_function_privilege('anon', 'public.list_reports(text,int,int)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.create_report(text,uuid,uuid,uuid,text,uuid,text,text)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.require_moderator()', 'EXECUTE'), 'anon cannot report, and clients cannot call the internal report creator or the moderator check');

-- ---- 22. Explainable job matching: facts, ordering, preferences, incomplete profiles -------------------------------------------------------
create function tests.sk(p text) returns uuid language sql stable as $$ select id from public.skills where name = p $$;
grant execute on function tests.sk(text) to public;
select is((select count(*)::int from public.freelancer_profiles where freelancer_id = tests.u('fd')), 1, 'the matching fixture freelancer has a profile');
-- fixture freelancer: city Pune; skills JavaScript, TypeScript, React; interested in IT with its first role; one 2-year experience entry
delete from public.freelancer_skills where freelancer_id = tests.u('fd');
delete from public.freelancer_interests where freelancer_id = tests.u('fd');
delete from public.experience_entries where freelancer_id = tests.u('fd');
delete from public.user_preferences where user_id = tests.u('fd');
update public.freelancer_profiles set city = 'Pune' where freelancer_id = tests.u('fd');
insert into public.freelancer_skills (freelancer_id, skill_id, level, years) values (tests.u('fd'), tests.sk('JavaScript'), 'intermediate', 2), (tests.u('fd'), tests.sk('TypeScript'), 'intermediate', 1), (tests.u('fd'), tests.sk('React'), 'beginner', 1);
insert into public.freelancer_interests (freelancer_id, industry_id, role_id)
  select tests.u('fd'), i.id, (select r.id from public.job_roles r where r.industry_id = i.id order by r.slug offset 0 limit 1) from public.industries i where i.slug = 'it';
insert into public.experience_entries (freelancer_id, title, start_date, end_date, is_current) values (tests.u('fd'), 'Fictional developer', '2023-01-01', '2025-01-01', false);
select set_config('t.co_a2', (select id::text from public.companies where owner_id = tests.u('ca')), false);
select set_config('t.mj1', tests.mk_job('MATCH exact (test)', current_setting('t.co_a2')::uuid, 'it', 0, 'years_1_3', 'one_time_project', 'per_project', 'fixed', 100000, null, null, true, interval '1 day', array[tests.sk('JavaScript'), tests.sk('TypeScript')])::text, false);
insert into public.job_skills (job_id, skill_id, requirement) values (current_setting('t.mj1')::uuid, tests.sk('React'), 'preferred'), (current_setting('t.mj1')::uuid, tests.sk('SEO'), 'preferred');
select set_config('t.mj2', tests.mk_job('MATCH partial (test)', current_setting('t.co_a2')::uuid, 'it', 0, 'years_1_3', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Pune', false, interval '2 days', array[tests.sk('JavaScript'), tests.sk('TypeScript'), tests.sk('Figma'), tests.sk('SEO')])::text, false);
select set_config('t.mj3', tests.mk_job('MATCH missing (test)', current_setting('t.co_a2')::uuid, 'it', 0, 'years_1_3', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Pune', false, interval '2 days', array[tests.sk('Figma'), tests.sk('SEO')])::text, false);
select set_config('t.mj4', tests.mk_job('MATCH other city (test)', current_setting('t.co_a2')::uuid, 'it', 0, 'years_3_plus', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Delhi', false, interval '2 days', array[tests.sk('JavaScript')])::text, false);
select set_config('t.mj5', tests.mk_job('MATCH unrelated (test)', current_setting('t.co_a2')::uuid, 'marketing', 0, 'years_1_3', 'one_time_project', 'per_project', 'fixed', 100000, null, 'Pune', false, interval '2 days', array[tests.sk('SEO')])::text, false);
select set_config('t.mj6', tests.mk_job('MATCH hourly (test)', current_setting('t.co_a2')::uuid, 'it', 0, 'years_1_3', 'part_time', 'per_hour', 'range', 40000, 60000, null, true, interval '2 days', array[tests.sk('JavaScript')])::text, false);
select set_config('t.mjt1', tests.mk_job('MATCH twin A (test)', current_setting('t.co_a2')::uuid, 'it', 0, 'years_1_3', 'one_time_project', 'per_project', 'fixed', 100000, null, null, true, interval '2 days', array[tests.sk('JavaScript')])::text, false);
select set_config('t.mjt2', tests.mk_job('MATCH twin B (test)', current_setting('t.co_a2')::uuid, 'it', 0, 'years_1_3', 'one_time_project', 'per_project', 'fixed', 100000, null, null, true, interval '2 days', array[tests.sk('JavaScript')])::text, false);

select tests.act_as('fd');
-- exact match
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,skills,required_found}', '2', 'exact match: both required skills are found');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,skills,required_total}', '2', 'out of two');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,skills,required_missing_names}', '[]', 'nothing required is missing');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,skills,preferred_found}', '1', 'one of two preferred skills is found, counted separately');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,skills,preferred_missing_names}', '["SEO"]', 'and the missing preferred skill is named');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,role,status}', 'role', 'the selected role matches');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,experience,status}', 'match', 'experience level is compatible');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,experience,years}', '2.0', 'from about two years of entered experience');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,location,status}', 'remote_ok', 'a remote job is location-compatible');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,candidate}', 'true', 'and is a recommendation candidate');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,conflicts}', '0', 'with no conflicts');
-- partial skills
select is(public.get_job_match(current_setting('t.mj2')::uuid) #>> '{match,skills,required_found}', '2', 'partial: two of four required skills are found');
select is(public.get_job_match(current_setting('t.mj2')::uuid) #>> '{match,skills,required_total}', '4', 'out of four');
select is(public.get_job_match(current_setting('t.mj2')::uuid) #>> '{match,skills,required_missing_names}', '["Figma", "SEO"]', 'the two missing skills are named');
select is(public.get_job_match(current_setting('t.mj2')::uuid) #>> '{match,order,required_tier}', '1', 'it ranks in the "some required skills" tier');
-- required skills missing
select is(public.get_job_match(current_setting('t.mj3')::uuid) #>> '{match,skills,required_found}', '0', 'missing: no required skill is found');
select is(public.get_job_match(current_setting('t.mj3')::uuid) #>> '{match,order,required_tier}', '2', 'it ranks in the last tier');
select is(public.get_job_match(current_setting('t.mj3')::uuid) #>> '{match,candidate}', 'true', 'but still appears because the role matches (nothing is hidden for missing skills alone)');
select is(public.get_job_match(current_setting('t.mj5')::uuid) #>> '{match,candidate}', 'false', 'a job sharing no skill, role or industry is not recommended');
select is(public.get_job_match(current_setting('t.mj5')::uuid) #>> '{match,role,status}', 'none', 'its industry is reported as outside the selected ones');
-- location mismatch vs remote
select is(public.get_job_match(current_setting('t.mj4')::uuid) #>> '{match,location,status}', 'different_city', 'location mismatch: a Delhi job against a Pune profile');
select is(public.get_job_match(current_setting('t.mj2')::uuid) #>> '{match,location,status}', 'same_city', 'a Pune job matches the profile city');
select is(public.get_job_match(current_setting('t.mj4')::uuid) #>> '{match,experience,status}', 'below', 'a 3+ year job against about two years is flagged as below, not hidden');
select is(public.get_job_match(current_setting('t.mj4')::uuid) #>> '{match,conflicts}', '2', 'and both conflicts are counted');
reset role;
insert into public.user_preferences (user_id, job_filters) values (tests.u('fd'), '{"version":1,"remoteOnly":true,"payType":null,"payMin":"","city":""}') on conflict (user_id) do update set job_filters = excluded.job_filters;
select tests.act_as('fd');
select is(public.get_job_match(current_setting('t.mj2')::uuid) #>> '{match,location,status}', 'remote_only_conflict', 'a remote-only saved filter conflicts with an on-site job');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,location,prefers_remote}', 'true', 'and a remote job reports that it matches the remote preference');
select lives_ok($q$select public.set_matching_preference('use_saved_filters', false)$q$, 'the freelancer stops matching from using saved filters');
select is(public.get_job_match(current_setting('t.mj2')::uuid) #>> '{match,location,status}', 'same_city', 'the saved remote-only filter is then ignored');
select lives_ok($q$select public.set_matching_preference('use_saved_filters', true)$q$, 'and turns it back on');
reset role;
update public.user_preferences set job_filters = '{"version":1,"city":"Delhi","payType":null,"payMin":""}' where user_id = tests.u('fd');
select tests.act_as('fd');
select is(public.get_job_match(current_setting('t.mj4')::uuid) #>> '{match,location,status}', 'same_city', 'a saved city filter is compared instead of the profile city');
select is(public.get_job_match(current_setting('t.mj4')::uuid) #>> '{match,location,source}', 'saved_filter', 'and the source says so');
reset role;
-- pay: no preference, not comparable, meets, below
update public.user_preferences set job_filters = '{"version":1,"payType":null,"payMin":""}' where user_id = tests.u('fd');
select tests.act_as('fd');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,pay,status}', 'no_preference', 'no pay preference saved: pay is not used');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,conflicts}', '0', 'and it counts for nothing against the job');
reset role;
update public.user_preferences set job_filters = '{"version":1,"payType":"per_hour","payMin":"500"}' where user_id = tests.u('fd');
select tests.act_as('fd');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,pay,status}', 'not_comparable', 'a per-hour preference is not compared with per-project pay');
select is(public.get_job_match(current_setting('t.mj6')::uuid) #>> '{match,pay,status}', 'meets', 'the hourly job (up to 600) meets a minimum of 500');
reset role;
update public.user_preferences set job_filters = '{"version":1,"payType":"per_hour","payMin":"700"}' where user_id = tests.u('fd');
select tests.act_as('fd');
select is(public.get_job_match(current_setting('t.mj6')::uuid) #>> '{match,pay,status}', 'below', 'and is below a minimum of 700');
reset role;
update public.user_preferences set job_filters = '{"version":1,"payType":"per_hour","payMin":""}' where user_id = tests.u('fd');
select tests.act_as('fd');
select is(public.get_job_match(current_setting('t.mj6')::uuid) #>> '{match,pay,status}', 'type_matches', 'a pay type without a minimum only compares the basis');
reset role;
update public.user_preferences set job_filters = '{}' where user_id = tests.u('fd');

-- ordering: stable, deterministic, documented
select tests.act_as('fd');
select is((select jsonb_agg(i ->> 'title' order by ord) from jsonb_array_elements(public.list_recommended_jobs(25, 0) -> 'items') with ordinality t(i, ord) where i ->> 'title' like 'MATCH %'),
  (select jsonb_agg(x) from (select 'MATCH exact (test)' as x, 0 as o, '' as id union all
     select title, 1, id::text from public.jobs where title in ('MATCH twin A (test)', 'MATCH twin B (test)', 'MATCH hourly (test)') union all
     select 'MATCH other city (test)', 2, '' union all select 'MATCH partial (test)', 3, '' union all select 'MATCH missing (test)', 4, '' order by o, id) q),
  'recommendations follow the documented order: all required skills, then role, then preferred skills, then conflicts, with equal jobs ordered by id');
select is(public.list_recommended_jobs(25, 0)::text, public.list_recommended_jobs(25, 0)::text, 'the same request returns exactly the same list');
select is((select jsonb_agg(i ->> 'id') from jsonb_array_elements(public.list_recommended_jobs(25, 0) -> 'items') i),
          (select jsonb_agg(i ->> 'id') from (select i from jsonb_array_elements(public.list_recommended_jobs(3, 0) -> 'items') i union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 3) -> 'items') i
             union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 6) -> 'items') i union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 9) -> 'items') i
             union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 12) -> 'items') i union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 15) -> 'items') i
             union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 18) -> 'items') i union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 21) -> 'items') i
             union all select i from jsonb_array_elements(public.list_recommended_jobs(3, 24) -> 'items') i) pages),
          'pages of three concatenate to the same list (stable pagination, no repeats or gaps)');
select ok(public.list_recommended_jobs(25, 0)::text !~* '(score|percent|rank_|fit_|probability)', 'no score, percentage or probability exists in the output');
select is((select count(*)::int from jsonb_array_elements(public.list_recommended_jobs(25, 0) -> 'items') i where i ->> 'title' = 'MATCH unrelated (test)'), 0, 'the unrelated job is not recommended');
select is(public.list_recommended_jobs(25, 0) #>> '{profile,enough}', 'true', 'the profile has enough information');
select is(public.list_recommended_jobs(25, 0) #>> '{profile,missing}', '[]', 'with nothing missing');
-- search still shows everything
select ok((public.search_open_jobs('MATCH unrelated') ->> 'total')::int = 1, 'ordinary search still finds the job that is not recommended');
select ok((public.search_open_jobs('MATCH partial') ->> 'total')::int = 1, 'and a recommended one');
-- dismiss and restore
select lives_ok(format($q$select public.dismiss_job_recommendation(%L)$q$, current_setting('t.mj2')), 'the freelancer dismisses a recommendation');
select is((select count(*)::int from jsonb_array_elements(public.list_recommended_jobs(25, 0) -> 'items') i where i ->> 'title' = 'MATCH partial (test)'), 0, 'it no longer appears in recommendations');
select is(public.list_recommended_jobs(25, 0) ->> 'dismissed_count', '1', 'and the dismissed count is shown so it can be undone');
select ok((public.search_open_jobs('MATCH partial') ->> 'total')::int = 1, 'but search still finds it');
select throws_ok($q$select public.dismiss_job_recommendation('00000000-0000-4000-8000-0000000000ff')$q$, 'P0002', 'not_found', 'an unknown job cannot be dismissed');
select is(public.restore_job_recommendations(current_setting('t.mj2')::uuid), 1, 'a dismissed recommendation can be restored');
select is((select count(*)::int from jsonb_array_elements(public.list_recommended_jobs(25, 0) -> 'items') i where i ->> 'title' = 'MATCH partial (test)'), 1, 'and it is back');
reset role;
select tests.act_as('fb');
select is((select count(*)::int from public.job_recommendation_dismissals), 0, 'another freelancer cannot read dismissals');
reset role;
-- user control of the feature
select tests.act_as('fd');
select is(public.get_matching_preferences() ->> 'enabled', 'true', 'recommendations are on by default');
select lives_ok($q$select public.set_matching_preference('enabled', false)$q$, 'the freelancer turns them off');
select is(public.list_recommended_jobs(25, 0) ->> 'enabled', 'false', 'the list says they are off');
select is(jsonb_array_length(public.list_recommended_jobs(25, 0) -> 'items'), 0, 'and returns nothing');
select throws_ok($q$select public.set_matching_preference('everything', true)$q$, '22023', 'invalid_matching_preference', 'unknown preferences are refused');
select throws_ok($q$update public.user_preferences set matching_prefs = '{"enabled": "no"}' where user_id = tests.u('fd')$q$, '22023', null, 'non-boolean values written directly are refused');
select lives_ok($q$select public.set_matching_preference('enabled', true)$q$, 'and back on');
reset role;
-- incomplete profiles: explained, never penalised
delete from public.freelancer_interests where freelancer_id = tests.u('fd');
delete from public.experience_entries where freelancer_id = tests.u('fd');
select tests.act_as('fd');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{profile,missing}', '["interests", "experience"]', 'incomplete: the missing profile areas are named');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,role,status}', 'unknown', 'role is "unknown", not "no match"');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,experience,status}', 'unknown', 'experience is "unknown", not "below"');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,experience,years}', null, 'no experience number is invented');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,conflicts}', '0', 'and missing data adds no conflict');
select is(public.list_recommended_jobs(25, 0) #>> '{profile,enough}', 'true', 'skills alone are enough to recommend');
select ok(jsonb_array_length(public.list_recommended_jobs(25, 0) -> 'items') >= 1, 'and recommendations still appear');
reset role;
delete from public.freelancer_skills where freelancer_id = tests.u('fd');
select tests.act_as('fd');
select is(public.list_recommended_jobs(25, 0) #>> '{profile,enough}', 'false', 'with no skills and no interests there is not enough information');
select is(public.list_recommended_jobs(25, 0) #>> '{profile,missing}', '["skills", "interests", "experience"]', 'all three areas are named');
select is(jsonb_array_length(public.list_recommended_jobs(25, 0) -> 'items'), 0, 'and no recommendations are invented');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{match,skills,required_found}', '0', 'the facts still say 0 required skills were found');
select is(public.get_job_match(current_setting('t.mj1')::uuid) #>> '{profile,has_skills}', 'false', 'together with the fact that the profile has no skills (so the screen can say so instead of "0 of 2")');
select ok((public.search_open_jobs('MATCH exact') ->> 'total')::int = 1, 'search is unaffected');
reset role;
-- who may ask, and what is never used
select tests.act_as('ca');
select throws_ok(format($q$select public.get_job_match(%L)$q$, current_setting('t.mj1')), 'P0002', 'not_found', 'a company cannot ask for a match');
select throws_ok($q$select public.list_recommended_jobs()$q$, 'P0002', 'not_found', 'or for recommendations');
reset role;
select tests.act_anon();
select throws_ok($q$select public.list_recommended_jobs()$q$, '42501', null, 'anonymous callers cannot');
reset role;
select ok(not has_function_privilege('authenticated', 'public.compute_job_match(uuid,uuid,jsonb)', 'EXECUTE') and not has_function_privilege('authenticated', 'public.matching_experience_years(uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.get_job_match(uuid)', 'EXECUTE'), 'the internal calculators are not callable by clients and anon cannot ask');
select ok(not exists (select 1 from pg_proc p where p.proname in ('compute_job_match', 'matching_profile_status', 'matching_experience_years', 'list_recommended_jobs', 'get_job_match', 'matching_saved_filters')
                      and p.prosrc ~* '\y(pan|gstin|age_years|legal_name|phone|employment_status|freelancer_verifications|company_verifications|email|cv_versions)\y'), 'the matching code never reads PAN, GSTIN, age, name, phone, e-mail, CV, verification or employment status');

-- closure: completed projects are read-only
select tests.act_as('cb');
select lives_ok($q$select public.set_project_state(current_setting('t.proj_d2')::uuid, 'completed')$q$, 'the company completes the project');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) #>> '{viewer,writable}', 'false', 'the overview says it is read-only');
select is(public.get_project_overview(current_setting('t.proj_d2')::uuid) ->> 'next_action', 'none', 'with no further action');
select throws_ok($q$insert into public.project_tasks (project_id, title, created_by) values (current_setting('t.proj_d2')::uuid, 'Late (test)', tests.u('cb'))$q$, '23514', 'read-only', 'no new tasks');
select throws_ok($q$insert into public.project_milestones (project_id, title, created_by) values (current_setting('t.proj_d2')::uuid, 'Late (test)', tests.u('cb'))$q$, '23514', 'read-only', 'no new milestones');
select throws_ok($q$select public.update_project_dates(current_setting('t.proj_d2')::uuid, null, null)$q$, '23514', 'project_closed', 'no date changes');
select throws_ok($q$update public.project_tasks set priority = 'low' where id = current_setting('t.task1')::uuid$q$, '23514', 'read-only', 'no task edits');
select throws_ok($q$select public.set_project_state(current_setting('t.proj_d2')::uuid, 'active')$q$, '23514', null, 'and it cannot be reopened');
select is((select jsonb_array_length(public.list_project_tasks(current_setting('t.proj_d2')::uuid))), 1, 'but the record stays readable');
reset role;
select tests.act_as('fc');
select throws_ok($q$select public.add_task_comment(current_setting('t.task1')::uuid, 'after close')$q$, '23514', 'project_closed', 'no comments after closure');
select throws_ok($q$insert into public.project_files (project_id, uploader_id, storage_bucket, storage_path, mime_type, size_bytes)
  values (current_setting('t.proj_d2')::uuid, tests.u('fc'), 'project-files', current_setting('t.proj_d2') || '/late/x.pdf', 'application/pdf', 10)$q$, '23514', 'read-only', 'no uploads after closure');
select is(public.list_project_files(current_setting('t.proj_d2')::uuid) #>> '{0,can_remove}', 'false', 'files cannot be removed after closure');
reset role;
select ok(not has_function_privilege('anon', 'public.get_project_overview(uuid)', 'EXECUTE') and not has_function_privilege('anon', 'public.list_project_files(uuid)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.project_party_name(uuid,uuid)', 'EXECUTE'), 'anon cannot execute the workroom functions and the internal helper is not callable by clients');

-- ---- 19b. Closed projects: the discussion is read-only, the feed records the closure ---------------------------------------------
select tests.act_as('fc');
select throws_ok($q$select public.send_project_message(current_setting('t.proj_d2')::uuid, 'after close')$q$, '23514', 'project_closed', 'no new messages after completion');
select throws_ok($q$select public.edit_project_message(current_setting('t.m2')::uuid, 'edit after close')$q$, '23514', 'project_closed', 'no edits');
select throws_ok($q$select public.delete_project_message(current_setting('t.m2')::uuid)$q$, '23514', 'project_closed', 'no deletions');
select ok(jsonb_array_length(public.list_project_messages(current_setting('t.proj_d2')::uuid) -> 'items') >= 3, 'but the discussion stays readable');
select ok(exists (select 1 from jsonb_array_elements(public.list_project_activity(current_setting('t.proj_d2')::uuid) -> 'items') x where x ->> 'summary' like '%to completed'), 'the completion is in the feed');
reset role;

-- ===========================================================================
-- 20. Product analytics (privacy-safe, server-written, deduplicated, never blocking)
-- Runs after every flow above, so the events below were produced by the real RPCs and triggers.
-- ===========================================================================
-- the flows above produced the funnel events
select ok((select count(distinct event_name) from public.analytics_events where event_name in (
  'account_created', 'job_published', 'application_submitted', 'application_status_changed', 'project_created',
  'task_updated', 'deliverable_submitted', 'revision_requested', 'deliverable_approved', 'project_completed', 'report_submitted', 'job_saved')) = 12,
  'apply, status changes, hire, tasks, deliverables, completion, reports and saves were recorded by triggers');
select ok((select count(*) from public.analytics_events where event_name = 'onboarding_completed') >= 1, 'onboarding completion is recorded');
select is((select count(*)::int from public.analytics_events where event_name = 'application_submitted'),
          (select count(*)::int from public.applications), 'exactly one application_submitted per application');
select is((select count(*)::int from public.analytics_events where event_name = 'project_created'),
          (select count(*)::int from public.projects), 'exactly one project_created per project, even after the hire retries above');
select is((select count(*)::int from public.analytics_events where event_name = 'application_status_changed'),
          (select count(*)::int from public.application_status_history where from_status is not null), 'one status event per recorded transition');

-- nothing personal is stored
select ok(not exists (select 1 from public.analytics_events e join public.profiles p on e::text like '%' || p.id::text || '%'), 'no raw user id anywhere in an event');
select ok(not exists (select 1 from public.analytics_events e join public.applications a on e::text like '%' || a.id::text || '%'), 'no raw application id (pseudonymous keys only)');
select ok(not exists (select 1 from public.analytics_events e join public.projects p on e::text like '%' || p.id::text || '%'), 'no raw project id');
select ok(not exists (select 1 from public.analytics_events e
                      where e.props::text ~ '@|\+?[0-9]{8,}|[A-Z]{5}[0-9]{4}[A-Z]|[0-9]{2}[A-Z]{5}[0-9]{4}|https?:|storage|\.pdf|token' ), 'no e-mail, phone, PAN, GSTIN, URL, file path or token in any payload');
select ok(not exists (select 1 from public.analytics_events e, jsonb_object_keys(e.props) k
                      where k not in ('role', 'steps', 'industry_id', 'role_id', 'pay_type', 'job_type', 'is_remote', 'source',
                                      'from_status', 'to_status', 'version_no', 'target_type', 'category', 'context_type')), 'only allow-listed property keys');
select ok(not exists (select 1 from information_schema.columns where table_name = 'analytics_events' and column_name <> 'event_name'
                      and column_name ~ '(name|email|phone|pan|gstin|title|text|body|url|path|note|feedback|details)'), 'the table has no column for names, contact data, free text, URLs or paths');
-- the payload check itself refuses personal data and free text
select ok(public.analytics_props_safe('{"role":"freelancer","steps":["details","cv"],"version_no":2,"is_remote":true}'), 'codes, small numbers and booleans pass');
select ok(not public.analytics_props_safe('{"role":"asha@example.test"}'), 'an e-mail is refused');
select ok(not public.analytics_props_safe('{"role":"ABCDE1234F"}'), 'a PAN-shaped value is refused');
select ok(not public.analytics_props_safe('{"role":"99DEMOA0001D1Z4"}'), 'a GSTIN is refused');
select ok(not public.analytics_props_safe('{"version_no":9876543210}'), 'a phone-sized number is refused');
select ok(not public.analytics_props_safe('{"source":"We need a logo for my shop"}'), 'free text is refused');
select ok(not public.analytics_props_safe('{"title":"x"}'), 'an unknown key is refused');
select ok(not public.analytics_props_safe('{"role":{"name":"x"}}'), 'nested objects are refused');
select throws_ok($q$insert into public.analytics_events (event_name, env, actor_role, props, dedupe_key)
  values ('job_viewed', 'development', 'system', '{"source":"https://x.test/cv.pdf"}', 'job_viewed:00000000000000000000000000000000')$q$, '23514', null, 'the table check refuses an unsafe payload even from a server session');

-- access: nobody but the server reads raw events; only moderators/admins get aggregates
select tests.act_as('fa');
select throws_ok($q$select count(*) from public.analytics_events$q$, '42501', null, 'a freelancer cannot read events');
select throws_ok($q$insert into public.analytics_events (event_name, env, actor_role, dedupe_key) values ('job_viewed', 'development', 'freelancer', 'job_viewed:11111111111111111111111111111111')$q$, '42501', null, 'or write them');
select throws_ok($q$select public.analytics_emit('job_viewed', 'x', null, null, null, null, null, null, '{}')$q$, '42501', null, 'or call the internal writer');
select throws_ok($q$select * from public.analytics_metrics(now() - interval '1 day', now())$q$, '42501', 'not_allowed', 'or read the metrics');
select throws_ok($q$select public.analytics_purge(1)$q$, '42501', null, 'or purge');
select throws_ok($q$select salt from public.analytics_secret$q$, '42501', null, 'and the salt is unreadable');
reset role;
select tests.act_as('ca');
select throws_ok($q$select * from public.analytics_metrics(now() - interval '1 day', now())$q$, '42501', 'not_allowed', 'a company cannot read the metrics');
reset role;
select tests.act_anon();
select throws_ok($q$select public.track_job_view('20000000-0000-4000-8000-000000000002', 'feed')$q$, '42501', null, 'anonymous callers cannot report views');
reset role;
select tests.act_as('adm');
select is((select count(*)::int from public.analytics_metrics(now() - interval '1 day', now() + interval '1 hour')), 16, 'a moderator gets the 16 aggregate metrics');
select ok((select bool_and(low_sample = (coalesce(denominator, numerator, 0) < 30)) from public.analytics_metrics(now() - interval '1 day', now() + interval '1 hour')), 'every metric with fewer than 30 cases is flagged as low sample');
select ok((select count(*) from public.analytics_metrics(now() - interval '1 day', now() + interval '1 hour') where denominator = 0 and unit not in ('count', 'hours_median') and value is not null) = 0, 'an empty denominator gives no value, never an invented 0 %');
select throws_ok($q$select * from public.analytics_metrics(now(), now() - interval '1 day')$q$, '22023', 'invalid_window', 'an inverted window is refused');
reset role;

-- job_viewed: freelancers only, fixed sources, one per job/source/day
select set_config('t.viewjob', (select id::text from public.jobs where state = 'open' order by created_at limit 1), true);
select tests.act_as('fb');
select lives_ok(format($q$select public.track_job_view(%L, 'feed')$q$, current_setting('t.viewjob')), 'a freelancer reports a view');
select lives_ok(format($q$select public.track_job_view(%L, 'feed')$q$, current_setting('t.viewjob')), 'a retry or reload is accepted');
select lives_ok(format($q$select public.track_job_view(%L, 'Free text source')$q$, current_setting('t.viewjob')), 'an unknown source is ignored without an error');
select lives_ok($q$select public.track_job_view('00000000-0000-4000-8000-00000000dead', 'feed')$q$, 'an unknown job is ignored without an error');
reset role;
select tests.act_as('ca');
select lives_ok(format($q$select public.track_job_view(%L, 'feed')$q$, current_setting('t.viewjob')), 'a company call is ignored');
reset role;
select is((select count(*)::int from public.analytics_events where event_name = 'job_viewed' and job_id = current_setting('t.viewjob')::uuid), 1,
          'one view recorded: retries are deduplicated, other sources/roles/jobs are not stored');

-- deduplication of the writer itself
select is((select count(*)::int from public.analytics_events where dedupe_key like 'application_submitted:%'),
          (select count(distinct dedupe_key)::int from public.analytics_events where dedupe_key like 'application_submitted:%'), 'dedupe keys are unique');
select lives_ok($q$select public.analytics_emit('report_submitted', 'retry-test', null, 'system', null, null, null, null, '{"target_type":"job"}')$q$, 'emit once');
select lives_ok($q$select public.analytics_emit('report_submitted', 'retry-test', null, 'system', null, null, null, null, '{"target_type":"job"}')$q$, 'emit the same fact again');
select is((select count(*)::int from public.analytics_events where props = '{"target_type":"job"}' and actor_role = 'system'), 1, 'the same fact is stored once');

-- analytics failure never blocks the product
alter table public.analytics_events add constraint analytics_test_block check (false) not valid;
select set_config('t.savejob', (select j.id::text from public.jobs j where j.state = 'open' and j.deadline_at > now()
  and not exists (select 1 from public.saved_jobs s where s.job_id = j.id and s.freelancer_id = tests.u('fb')) order by j.created_at limit 1), true);
select tests.act_as('fb');
select lives_ok(format($q$select public.save_job(%L)$q$, current_setting('t.savejob')), 'saving a job works while analytics writes fail');
select lives_ok(format($q$select public.track_job_view(%L, 'saved')$q$, current_setting('t.savejob')), 'a failed view write is swallowed');
reset role;
select ok(exists (select 1 from public.saved_jobs where job_id = current_setting('t.savejob')::uuid and freelancer_id = tests.u('fb')), 'the save itself was committed');
select lives_ok($q$insert into public.reports (reporter_id, target_type, job_id, category) values (tests.u('fc'), 'job', current_setting('t.savejob')::uuid, 'other')$q$,
  'a report is stored while analytics writes fail');
alter table public.analytics_events drop constraint analytics_test_block;

-- kill switch
update public.app_settings set value = 'false' where key = 'analytics_enabled';
select tests.act_as('fb');
select lives_ok(format($q$select public.track_job_view(%L, 'recommended')$q$, current_setting('t.viewjob')), 'with analytics disabled the call still succeeds');
reset role;
select is((select count(*)::int from public.analytics_events where event_name = 'job_viewed' and props ->> 'source' = 'recommended'), 0, 'but nothing is recorded');
update public.app_settings set value = 'true' where key = 'analytics_enabled';

-- ===========================================================================
-- 12. Admin / moderation boundary and audit trail
-- ===========================================================================
insert into public.audit_events (actor_id, action, entity_type, meta) values (tests.u('adm'), 'test_event', 'profile', '{}');
select tests.act_as('adm');
select ok((select count(*) >= 1 from public.audit_events), 'admin can read the audit trail');
reset role;
select tests.act_as('fa');
select is((select count(*)::int from public.audit_events), 0, 'a freelancer cannot read audit events');
reset role;
select throws_ok($q$update public.audit_events set action = 'x'$q$, '42501', 'append-only', 'audit events are immutable');

-- Suspended accounts cannot act (role-gated writes/RPCs fail); reading their own data stays possible.
update public.profiles set account_state = 'suspended' where id = tests.u('fc');
select tests.act_as('fc');
select throws_ok($q$select public.apply_to_job('20000000-0000-4000-8000-000000000002')$q$, '42501', 'only_freelancers_can_apply',
  'a suspended user cannot apply');
select throws_ok($q$insert into public.portfolio_items (freelancer_id, title, summary, contribution_role)
  values (tests.u('fc'), 'Suspended sample', 'x', 'y')$q$, '42501', null, 'a suspended user cannot create content');
select is((select count(*)::int from public.job_feed where company_id in ('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000b')), 0, 'a suspended freelancer sees no job feed');
reset role;

select * from finish();
rollback;
