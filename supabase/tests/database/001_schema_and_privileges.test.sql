-- pgTAP: structural security checks (no fixtures needed).
-- Run with `supabase test db` against a LOCAL stack (or the PGlite harness).
begin;
select no_plan();

-- RLS is on for every table in public ---------------------------------------------
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'RLS is enabled on every table in public');

-- anon has no privilege on any public table or view ----------------------------------
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v')
     and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('anon', c.oid, 'INSERT')
       or has_table_privilege('anon', c.oid, 'UPDATE') or has_table_privilege('anon', c.oid, 'DELETE'))),
  0, 'anon has no table/view privileges in public');

-- No write privilege for clients on RPC-only / server-written tables -----------------
select is(
  (select count(*)::int
   from unnest(array[
     'applications', 'application_snapshots', 'application_status_history', 'freelancer_verifications',
     'company_verifications', 'projects', 'notifications', 'project_activity', 'deliverable_versions',
     'deliverable_reviews', 'audit_events', 'consent_records', 'app_settings']) t(name),
   unnest(array['INSERT', 'UPDATE', 'DELETE']) p(priv)
   where has_table_privilege('authenticated', 'public.' || t.name, p.priv)
     and not (t.name = 'notifications' and p.priv = 'UPDATE')), -- notifications: column-limited read_at update
  0, 'authenticated has no direct INSERT/UPDATE/DELETE on server-written tables');

select ok(not has_column_privilege('authenticated', 'public.notifications', 'title', 'UPDATE')
          and has_column_privilege('authenticated', 'public.notifications', 'read_at', 'UPDATE'),
          'notifications: only read_at is client-updatable');

-- Protected columns are not client-writable --------------------------------------------
select ok(not has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE'), 'profiles.role is not updatable');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'account_state', 'UPDATE'), 'profiles.account_state is not updatable');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'role', 'INSERT'), 'profiles.role is not insertable');
select ok(not has_column_privilege('authenticated', 'public.companies', 'owner_id', 'UPDATE'), 'companies.owner_id is not updatable');
select ok(not has_column_privilege('authenticated', 'public.companies', 'owner_id', 'SELECT'), 'companies.owner_id is not readable by clients');
select ok(not has_column_privilege('authenticated', 'public.jobs', 'state', 'UPDATE'), 'jobs.state is not updatable');
select ok(not has_column_privilege('authenticated', 'public.jobs', 'state', 'INSERT'), 'jobs.state is not insertable');
select ok(not has_column_privilege('authenticated', 'public.jobs', 'company_id', 'UPDATE'), 'jobs.company_id is not updatable');
select ok(not has_column_privilege('authenticated', 'public.jobs', 'hires_count', 'UPDATE'), 'jobs.hires_count is not updatable');
select ok(not has_column_privilege('authenticated', 'public.company_private', 'gstin', 'UPDATE'), 'company_private.gstin is not updatable by users');
select ok(not has_column_privilege('authenticated', 'public.project_files', 'storage_path', 'UPDATE'), 'project_files.storage_path is not updatable');
select ok(not has_column_privilege('authenticated', 'public.freelancer_verifications', 'consent_id', 'SELECT')
          and not has_column_privilege('authenticated', 'public.freelancer_verifications', 'result_meta', 'SELECT')
          and not has_column_privilege('authenticated', 'public.freelancer_verifications', 'provider_reference', 'SELECT'),
          'verification reference/consent/result details are not client-readable');

-- No column can hold a PAN or similar identifiers --------------------------------------
select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'public' and column_name ~* '(^|_)(pan|aadhaar|aadhar|passport)(_|$)'),
  0, 'no column is named like a PAN / government id');

-- Immutability triggers exist on append-only tables ---------------------------------------
select is(
  (select count(distinct c.relname)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal and c.relname in (
     'application_snapshots', 'application_status_history', 'deliverable_versions', 'deliverable_reviews',
     'project_activity', 'audit_events', 'consent_records')
     and t.tgfoid = 'public.reject_modification()'::regprocedure),
  7, 'append-only tables have the immutability trigger');

-- Referential integrity ties a project to its exact job/application/parties -------------------
select is(
  (select count(*)::int from pg_constraint
   where conrelid = 'public.projects'::regclass and contype = 'f' and array_length(conkey, 1) = 3
     and confrelid = 'public.applications'::regclass),
  1, 'projects has a composite FK (application, job, freelancer) -> applications');
select is(
  (select count(*)::int from pg_constraint
   where conrelid = 'public.projects'::regclass and contype = 'f' and array_length(conkey, 1) = 2
     and confrelid = 'public.jobs'::regclass),
  1, 'projects has a composite FK (job, company) -> jobs');
select is(
  (select count(*)::int from pg_constraint
   where conrelid = 'public.applications'::regclass and contype = 'u' and array_length(conkey, 1) = 2),
  1, 'applications has the unique (job_id, freelancer_id) constraint');

-- Function exposure ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.apply_to_job(uuid,text)', 'EXECUTE'), 'anon cannot execute apply_to_job');
select ok(has_function_privilege('authenticated', 'public.apply_to_job(uuid,text)', 'EXECUTE'), 'authenticated can execute apply_to_job');
select ok(not has_function_privilege('authenticated', 'public.notify(uuid,public.notification_type,text,text,text,text,uuid,text)', 'EXECUTE'),
          'clients cannot execute notify');
select ok(not has_function_privilege('authenticated', 'public.build_application_snapshot(uuid)', 'EXECUTE'),
          'clients cannot execute build_application_snapshot');
select ok(not has_function_privilege('authenticated', 'public.log_activity(uuid,public.activity_action,text,uuid,text)', 'EXECUTE'),
          'clients cannot execute log_activity');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'every SECURITY DEFINER function pins search_path');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and (has_function_privilege('anon', p.oid, 'EXECUTE'))),
  0, 'anon can execute no SECURITY DEFINER function');

select ok(has_function_privilege('authenticated', 'public.my_company()', 'EXECUTE') and not has_function_privilege('anon', 'public.my_company()', 'EXECUTE'), 'my_company is for authenticated users only');
select ok(has_function_privilege('authenticated', 'public.public_freelancer_profile(uuid)', 'EXECUTE') and not has_function_privilege('anon', 'public.public_freelancer_profile(uuid)', 'EXECUTE'), 'public_freelancer_profile is for authenticated users only');
select ok(has_function_privilege('authenticated', 'public.reorder_profile_items(text,uuid[])', 'EXECUTE') and not has_function_privilege('anon', 'public.reorder_profile_items(text,uuid[])', 'EXECUTE'), 'reorder_profile_items is for authenticated users only');
select ok(not has_table_privilege('anon', 'public.portfolio_items', 'SELECT') and not has_table_privilege('anon', 'public.freelancer_skill_sectors', 'SELECT'), 'anon has no access to portfolio items or skill sectors');
select ok(not has_column_privilege('authenticated', 'public.portfolio_items', 'freelancer_id', 'UPDATE') and not has_column_privilege('authenticated', 'public.portfolio_items', 'id', 'INSERT'), 'portfolio item owner and id are not client-writable');
select ok(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name in ('portfolio_items', 'portfolio_media') and column_name ~ 'verif'), 'portfolio tables have no verification column (nothing is independently verified)');
select ok(has_function_privilege('authenticated', 'public.save_company_details(text,text,text,text,text,text,text)', 'EXECUTE') and not has_function_privilege('anon', 'public.save_company_details(text,text,text,text,text,text,text)', 'EXECUTE'), 'save_company_details is for authenticated users only');
select ok(not has_function_privilege('authenticated', 'public.company_reset_verification(uuid)', 'EXECUTE'), 'clients cannot reset a verification directly');
select ok(not has_column_privilege('authenticated', 'public.company_private', 'gstin', 'UPDATE') and not has_column_privilege('authenticated', 'public.company_verifications', 'state', 'UPDATE'), 'GSTIN and verification state are still not directly writable');

-- Views ---------------------------------------------------------------------------------------
select ok((select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.company_public'::regclass),
          'company_public is security_invoker');
select ok((select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.job_feed'::regclass),
          'job_feed is security_invoker');
select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'public' and table_name in ('company_public', 'job_feed')
     and column_name in ('gstin', 'phone', 'contact_email', 'address_line', 'owner_id')),
  0, 'public views expose no private company columns');

-- Storage -------------------------------------------------------------------------------------
select is(
  (select count(*)::int from storage.buckets
   where id in ('cvs', 'portfolio-private', 'project-files', 'deliverables') and public),
  0, 'CV, portfolio, project-file and deliverable buckets are private');
select ok((select public from storage.buckets where id = 'company-logos'), 'company-logos is the only public bucket');
select is(
  (select count(*)::int from storage.buckets where id in ('cvs', 'portfolio-private', 'company-logos', 'project-files', 'deliverables')
     and (file_size_limit is null or allowed_mime_types is null)),
  0, 'every bucket has a size limit and a mime allow-list');
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and roles::text like '%anon%'),
  0, 'no storage policy applies to anon');

-- Settings defaults are production-safe ----------------------------------------------------------
select ok(exists (select 1 from public.app_settings where key = 'local_seed')
          or (select value from public.app_settings where key = 'environment') = '"production"'::jsonb,
          'environment defaults to production (unless the LOCAL seed switched it)');
select ok(exists (select 1 from public.app_settings where key = 'local_seed')
          or (select value from public.app_settings where key = 'allow_demo_verification') = 'false'::jsonb,
          'demo verification defaults to off (unless the LOCAL seed enabled it)');
select ok(exists (select 1 from public.app_settings where key = 'local_seed')
          or not exists (select 1 from public.app_settings where key = 'min_freelancer_age'),
          'minimum age is NOT silently defaulted by migrations (open decision; the LOCAL seed sets it)');
update public.app_settings set value = 'false' where key = 'allow_demo_verification';
update public.app_settings set value = '"production"' where key = 'environment';
select throws_ok($q$update public.app_settings set value = 'true' where key = 'allow_demo_verification'$q$,
  '42501', 'production', 'demo verification cannot be enabled while environment = production');

select * from finish();
rollback;
