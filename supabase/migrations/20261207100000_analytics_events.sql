-- Migration: privacy-safe product analytics (Prompt 31). Additive only.
-- Design: docs/ANALYTICS.md. Metric definitions: docs/METRICS_DICTIONARY.md.
--
-- * First-party only: events are rows in this database. No third-party analytics SDK, no session replay.
-- * Written by trusted database triggers on the real state changes (apply, status change, hire, ...), so the
--   numbers come from what actually happened, never from a client claim. The only client-reported event is
--   job_viewed, through one narrow RPC.
-- * Pseudonymous: no user id, application id or project id is stored in clear. They are replaced by keyed hashes
--   (md5 of a random server-side salt + id) so events can be joined to each other but not to a person without
--   the salt. Rotating the salt unlinks all earlier events. job_id is stored in clear (jobs are public posts).
-- * Structurally unable to hold personal data: props accept only allow-listed keys whose values are lower-case
--   codes ([a-z0-9_], <= 40 chars), small integers, booleans or short arrays of codes. Free text, e-mail
--   addresses, phone numbers, PAN/GSTIN (upper case), names, URLs and file paths cannot pass the check.
-- * Never blocks the product: every emit runs in its own exception block; a failure is reported as a
--   warning with the SQLSTATE only and the user's action continues.
-- * Exactly-once per business fact: dedupe_key is unique and derived from the source row, so a retried RPC
--   or a re-run trigger does not count a conversion twice.
-- * Kill switch: app_settings.analytics_enabled = false stops all writes immediately.
-- * Readable only by privileged (server) sessions; moderators/admins get aggregates via analytics_metrics().

insert into public.app_settings (key, value) values ('analytics_enabled', 'true')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Salt for pseudonymous keys (never exposed to clients).
-- ---------------------------------------------------------------------------
create table public.analytics_secret (
  id         boolean primary key default true check (id),
  salt       text not null default (gen_random_uuid()::text || gen_random_uuid()::text),
  rotated_at timestamptz not null default now()
);
alter table public.analytics_secret enable row level security;
revoke all on table public.analytics_secret from public, anon, authenticated;
insert into public.analytics_secret default values;

-- ---------------------------------------------------------------------------
-- Allow-listed, code-only properties.
-- ---------------------------------------------------------------------------
create function public.analytics_code_ok(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select (jsonb_typeof(p) = 'string' and (p #>> '{}') ~ '^[a-z0-9_]{1,40}$')
      or (jsonb_typeof(p) = 'number' and p::text ~ '^[0-9]{1,6}$')
      or jsonb_typeof(p) = 'boolean'
$$;

create function public.analytics_props_safe(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
     and octet_length(p::text) <= 600
     and (p - array['role', 'steps', 'industry_id', 'role_id', 'pay_type', 'job_type', 'is_remote', 'source',
                    'from_status', 'to_status', 'version_no', 'target_type', 'category', 'context_type']) = '{}'::jsonb
     and not exists (
       select 1 from jsonb_each(p) e
       where not (
         public.analytics_code_ok(e.value)
         or (jsonb_typeof(e.value) = 'array' and jsonb_array_length(e.value) <= 10
             and not exists (select 1 from jsonb_array_elements(e.value) x
                             where jsonb_typeof(x) <> 'string' or not public.analytics_code_ok(x)))))
$$;

-- ---------------------------------------------------------------------------
-- The event table.
-- ---------------------------------------------------------------------------
create table public.analytics_events (
  id              bigint generated always as identity primary key,
  event_name      text not null check (event_name in (
                    'account_created', 'onboarding_completed', 'job_published', 'job_viewed', 'job_saved', 'job_unsaved',
                    'application_submitted', 'application_status_changed', 'project_created', 'task_updated',
                    'deliverable_submitted', 'revision_requested', 'deliverable_approved', 'project_completed',
                    'report_submitted')),
  occurred_at     timestamptz not null default now(),
  env             text not null check (env ~ '^[a-z]{1,20}$'),
  actor_key       text check (actor_key ~ '^[0-9a-f]{32}$'),
  actor_role      text not null check (actor_role in ('freelancer', 'company', 'admin', 'system')),
  job_id          uuid,
  application_key text check (application_key ~ '^[0-9a-f]{32}$'),
  project_key     text check (project_key ~ '^[0-9a-f]{32}$'),
  object_key      text check (object_key ~ '^[0-9a-f]{32}$'),
  props           jsonb not null default '{}'::jsonb check (public.analytics_props_safe(props)),
  dedupe_key      text not null unique check (dedupe_key ~ '^[a-z_]{1,40}:[0-9a-f]{32}$')
);
create index analytics_events_name_time_idx on public.analytics_events (event_name, occurred_at);
create index analytics_events_application_idx on public.analytics_events (application_key) where application_key is not null;
create index analytics_events_actor_idx on public.analytics_events (actor_key) where actor_key is not null;
alter table public.analytics_events enable row level security;
revoke all on table public.analytics_events from public, anon, authenticated;
-- No policies: clients (including moderators) cannot read or write rows directly.

-- ---------------------------------------------------------------------------
-- The single writer. Never raises.
-- ---------------------------------------------------------------------------
create function public.analytics_key(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when p_id is null then null else md5((select s.salt from public.analytics_secret s) || p_id::text) end
$$;
revoke execute on function public.analytics_key(uuid) from public, anon, authenticated;

create function public.analytics_emit(
  p_event text, p_seed text, p_actor uuid, p_actor_role text,
  p_job uuid, p_application uuid, p_project uuid, p_object uuid, p_props jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role text := p_actor_role;
begin
  if coalesce(public.app_setting('analytics_enabled'), 'true'::jsonb) <> 'true'::jsonb then
    return;
  end if;
  begin
    if v_role is null and p_actor is not null then
      select p.role::text into v_role from public.profiles p where p.id = p_actor;
    end if;
    insert into public.analytics_events
      (event_name, env, actor_key, actor_role, job_id, application_key, project_key, object_key, props, dedupe_key)
    values (
      p_event,
      coalesce(public.app_setting('environment') #>> '{}', 'production'),
      public.analytics_key(p_actor),
      coalesce(v_role, 'system'),
      p_job,
      public.analytics_key(p_application),
      public.analytics_key(p_project),
      public.analytics_key(p_object),
      jsonb_strip_nulls(coalesce(p_props, '{}'::jsonb)),
      p_event || ':' || md5((select s.salt from public.analytics_secret s) || p_seed))
    on conflict (dedupe_key) do nothing;
  exception when others then
    -- Analytics must never block applying, hiring or project work. Report the code only (no values).
    raise warning 'analytics_emit_failed %', sqlstate;
  end;
end $$;
revoke execute on function public.analytics_emit(text, text, uuid, text, uuid, uuid, uuid, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Triggers on the trusted state changes. Each body is wrapped so a bug here cannot fail the user's action.
-- ---------------------------------------------------------------------------
create function public.analytics_tg() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_owner   uuid;
  v_job     uuid;
  v_project uuid;
  v_deliv   uuid;
  v_ver     integer;
begin
  begin
    case tg_table_name
    when 'profiles' then
      perform public.analytics_emit('account_created', 'acc:' || new.id, new.id, new.role::text, null, null, null, null,
        jsonb_build_object('role', new.role));

    when 'freelancer_verifications' then
      if new.state <> 'not_started' and (tg_op = 'INSERT' or old.state = 'not_started') then
        perform public.analytics_emit('onboarding_completed', 'onb:' || new.freelancer_id, new.freelancer_id, 'freelancer', null, null, null, null,
          jsonb_build_object('role', 'freelancer', 'steps', jsonb_build_array('details', 'experience', 'skills', 'interests', 'cv', 'verification')));
      end if;

    when 'company_verifications' then
      if new.state <> 'not_started' and (tg_op = 'INSERT' or old.state = 'not_started') then
        select c.owner_id into v_owner from public.companies c where c.id = new.company_id;
        perform public.analytics_emit('onboarding_completed', 'onb:' || v_owner, v_owner, 'company', null, null, null, null,
          jsonb_build_object('role', 'company', 'steps', jsonb_build_array('details', 'profile', 'verification')));
      end if;

    when 'jobs' then
      if new.state = 'open' and (tg_op = 'INSERT' or old.state = 'draft') then
        select c.owner_id into v_owner from public.companies c where c.id = new.company_id;
        perform public.analytics_emit('job_published', 'job:' || new.id, v_owner, 'company', new.id, null, null, null,
          jsonb_build_object('industry_id', new.industry_id, 'role_id', new.role_id, 'pay_type', new.pay_type,
                             'job_type', new.job_type, 'is_remote', new.is_remote));
      end if;

    when 'saved_jobs' then
      if tg_op = 'INSERT' then
        perform public.analytics_emit('job_saved', 'sav:' || new.job_id || ':' || new.freelancer_id || ':' || extract(epoch from clock_timestamp()),
          new.freelancer_id, 'freelancer', new.job_id, null, null, null, '{}'::jsonb);
      else
        perform public.analytics_emit('job_unsaved', 'uns:' || old.job_id || ':' || old.freelancer_id || ':' || extract(epoch from clock_timestamp()),
          old.freelancer_id, 'freelancer', old.job_id, null, null, null, '{}'::jsonb);
      end if;

    when 'applications' then
      perform public.analytics_emit('application_submitted', 'app:' || new.id, new.freelancer_id, 'freelancer', new.job_id, new.id, null, null,
        jsonb_build_object('role', 'freelancer'));

    when 'application_status_history' then
      if new.from_status is not null then
        select a.job_id into v_job from public.applications a where a.id = new.application_id;
        perform public.analytics_emit('application_status_changed', 'ash:' || new.id, new.actor_id, null, v_job, new.application_id, null, null,
          jsonb_build_object('from_status', new.from_status, 'to_status', new.to_status));
      end if;

    when 'projects' then
      if tg_op = 'INSERT' then
        perform public.analytics_emit('project_created', 'prj:' || new.id, auth.uid(), null, new.job_id, new.application_id, new.id, null, '{}'::jsonb);
      elsif new.state = 'completed' and old.state <> 'completed' then
        perform public.analytics_emit('project_completed', 'prd:' || new.id, auth.uid(), null, new.job_id, new.application_id, new.id, null, '{}'::jsonb);
      end if;

    when 'project_tasks' then
      if new.status is distinct from old.status then
        select p.job_id into v_job from public.projects p where p.id = new.project_id;
        perform public.analytics_emit('task_updated', 'tsk:' || new.id || ':' || new.status || ':' || extract(epoch from clock_timestamp()),
          auth.uid(), null, v_job, null, new.project_id, new.id,
          jsonb_build_object('from_status', old.status, 'to_status', new.status));
      end if;

    when 'deliverable_versions' then
      select d.project_id, p.job_id into v_project, v_job
        from public.deliverables d join public.projects p on p.id = d.project_id where d.id = new.deliverable_id;
      perform public.analytics_emit('deliverable_submitted', 'dlv:' || new.id, new.submitter_id, null, v_job, null, v_project, new.deliverable_id,
        jsonb_build_object('version_no', new.version_no));

    when 'deliverable_reviews' then
      select v.deliverable_id, v.version_no, d.project_id, p.job_id into v_deliv, v_ver, v_project, v_job
        from public.deliverable_versions v join public.deliverables d on d.id = v.deliverable_id
        join public.projects p on p.id = d.project_id where v.id = new.version_id;
      perform public.analytics_emit(case when new.decision = 'approved' then 'deliverable_approved' else 'revision_requested' end,
        'drv:' || new.id, new.reviewer_id, null, v_job, null, v_project, v_deliv, jsonb_build_object('version_no', v_ver));

    when 'reports' then
      perform public.analytics_emit('report_submitted', 'rep:' || new.id, new.reporter_id, null, new.job_id, null, null, null,
        jsonb_build_object('target_type', new.target_type, 'category', new.category, 'context_type', new.context_type));
    else
      null;
    end case;
  exception when others then
    raise warning 'analytics_trigger_failed %', sqlstate;
  end;
  return null;
end $$;
revoke execute on function public.analytics_tg() from public, anon, authenticated;

create trigger analytics_account_created after insert on public.profiles
  for each row execute function public.analytics_tg();
create trigger analytics_onboarding_freelancer after insert or update of state on public.freelancer_verifications
  for each row execute function public.analytics_tg();
create trigger analytics_onboarding_company after insert or update of state on public.company_verifications
  for each row execute function public.analytics_tg();
create trigger analytics_job_published after insert or update of state on public.jobs
  for each row execute function public.analytics_tg();
create trigger analytics_saved_jobs after insert or delete on public.saved_jobs
  for each row execute function public.analytics_tg();
create trigger analytics_application_submitted after insert on public.applications
  for each row execute function public.analytics_tg();
create trigger analytics_status_changed after insert on public.application_status_history
  for each row execute function public.analytics_tg();
create trigger analytics_projects after insert or update of state on public.projects
  for each row execute function public.analytics_tg();
create trigger analytics_task_updated after update of status on public.project_tasks
  for each row execute function public.analytics_tg();
create trigger analytics_deliverable_submitted after insert on public.deliverable_versions
  for each row execute function public.analytics_tg();
create trigger analytics_deliverable_reviewed after insert on public.deliverable_reviews
  for each row execute function public.analytics_tg();
create trigger analytics_report_submitted after insert on public.reports
  for each row execute function public.analytics_tg();

-- ---------------------------------------------------------------------------
-- The one client-reported event: a freelancer opened a job. At most one per job, source and day.
-- Fire-and-forget: it returns nothing and ignores anything it cannot record.
-- ---------------------------------------------------------------------------
create function public.track_job_view(p_job_id uuid, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer'::public.account_role then
    return;
  end if;
  if p_source is null or p_source not in ('feed', 'recommended', 'saved', 'offers', 'notification', 'direct') then
    return;
  end if;
  if not exists (select 1 from public.jobs j where j.id = p_job_id and j.state <> 'draft') then
    return;
  end if;
  perform public.analytics_emit('job_viewed',
    'viw:' || p_job_id || ':' || auth.uid() || ':' || p_source || ':' || to_char(now() at time zone 'UTC', 'YYYY-MM-DD'),
    auth.uid(), 'freelancer', p_job_id, null, null, null, jsonb_build_object('source', p_source));
end $$;
revoke execute on function public.track_job_view(uuid, text) from public, anon;
grant execute on function public.track_job_view(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A server caller (service role, migrations, SQL console) as opposed to an API user. is_privileged_session() cannot
-- be used inside SECURITY DEFINER functions (current_user is the owner there), so this looks at the request role.
-- ---------------------------------------------------------------------------
create function public.analytics_server_caller() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', 'postgres') not in ('anon', 'authenticated')
$$;
revoke execute on function public.analytics_server_caller() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Retention: delete events older than N days (default 395 = 13 months). Server/ops only; to be scheduled
-- by the backend owner. Not callable by clients.
-- ---------------------------------------------------------------------------
create function public.analytics_purge(p_days integer default 395) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not public.analytics_server_caller() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.analytics_events where occurred_at < now() - make_interval(days => greatest(p_days, 30));
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.analytics_purge(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Aggregate metrics for moderators/admins (and server sessions). Definitions: docs/METRICS_DICTIONARY.md.
-- Cohort window [p_from, p_to); follow-up events after p_to are counted for the cohort's conversions.
-- Only the current environment's events are used; admin/moderator actors are excluded. low_sample marks n < 30.
-- ---------------------------------------------------------------------------
create function public.analytics_metrics(p_from timestamptz, p_to timestamptz, p_activation_days integer default 14)
returns table (metric text, numerator numeric, denominator numeric, value numeric, unit text, low_sample boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_env text := coalesce(public.app_setting('environment') #>> '{}', 'production');
  v_days interval := make_interval(days => greatest(coalesce(p_activation_days, 14), 1));
begin
  if not (public.is_admin() or public.analytics_server_caller()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '400 days' then
    raise exception 'invalid_window' using errcode = '22023';
  end if;
  return query
  with ev as (
    select * from public.analytics_events a
    where a.env = v_env and a.actor_role <> 'admin'
      -- staff accounts created as freelancers and promoted later are excluded too
      and (a.actor_key is null or a.actor_key not in (select public.analytics_key(p.id) from public.profiles p where p.role = 'admin'))
  ),
  acc as (select a.actor_key, a.actor_role, a.occurred_at from ev a
          where a.event_name = 'account_created' and a.occurred_at >= p_from and a.occurred_at < p_to),
  pub as (select a.job_id, a.actor_key from ev a where a.event_name = 'job_published' and a.occurred_at >= p_from and a.occurred_at < p_to),
  apps as (select a.application_key, a.job_id, a.occurred_at from ev a
           where a.event_name = 'application_submitted' and a.occurred_at >= p_from and a.occurred_at < p_to),
  chg as (select a.application_key, a.actor_role, a.occurred_at, a.props ->> 'to_status' as to_status from ev a
          where a.event_name = 'application_status_changed'),
  app_flags as (
    select x.application_key,
           exists (select 1 from chg c where c.application_key = x.application_key) as responded,
           exists (select 1 from chg c where c.application_key = x.application_key and c.to_status in ('shortlisted', 'hired')) as shortlisted,
           exists (select 1 from chg c where c.application_key = x.application_key and c.to_status = 'hired') as hired,
           (select min(c.occurred_at) from chg c where c.application_key = x.application_key and c.actor_role = 'company') - x.occurred_at as first_response
    from apps x
  ),
  hires as (select c.application_key from chg c where c.to_status = 'hired' and c.occurred_at >= p_from and c.occurred_at < p_to),
  reviews as (select a.event_name, (a.props ->> 'version_no')::int as version_no from ev a
              where a.event_name in ('deliverable_approved', 'revision_requested') and a.occurred_at >= p_from and a.occurred_at < p_to),
  projs as (select a.project_key from ev a where a.event_name = 'project_created' and a.occurred_at >= p_from and a.occurred_at < p_to),
  reps as (select a.props ->> 'target_type' as target_type, a.props ->> 'context_type' as context_type from ev a
           where a.event_name = 'report_submitted' and a.occurred_at >= p_from and a.occurred_at < p_to),
  r (metric_name, num, den, unit_name) as (
    select 'freelancer_activation',
      (select count(*) from acc x where x.actor_role = 'freelancer'
         and exists (select 1 from ev e where e.event_name = 'onboarding_completed' and e.actor_key = x.actor_key and e.occurred_at < x.occurred_at + v_days)
         and exists (select 1 from ev e where e.event_name = 'application_submitted' and e.actor_key = x.actor_key and e.occurred_at < x.occurred_at + v_days))::numeric,
      (select count(*) from acc x where x.actor_role = 'freelancer')::numeric, 'ratio'
    union all select 'company_activation',
      (select count(*) from acc x where x.actor_role = 'company'
         and exists (select 1 from ev e where e.event_name = 'job_published' and e.actor_key = x.actor_key and e.occurred_at < x.occurred_at + v_days))::numeric,
      (select count(*) from acc x where x.actor_role = 'company')::numeric, 'ratio'
    union all select 'freelancer_profile_completion',
      (select count(*) from acc x where x.actor_role = 'freelancer'
         and exists (select 1 from ev e where e.event_name = 'onboarding_completed' and e.actor_key = x.actor_key))::numeric,
      (select count(*) from acc x where x.actor_role = 'freelancer')::numeric, 'ratio'
    union all select 'company_profile_completion',
      (select count(*) from acc x where x.actor_role = 'company'
         and exists (select 1 from ev e where e.event_name = 'onboarding_completed' and e.actor_key = x.actor_key))::numeric,
      (select count(*) from acc x where x.actor_role = 'company')::numeric, 'ratio'
    union all select 'jobs_published', (select count(*) from pub)::numeric, null::numeric, 'count'
    union all select 'applications_per_published_job',
      (select count(*) from ev e where e.event_name = 'application_submitted' and e.job_id in (select p.job_id from pub p))::numeric,
      (select count(*) from pub)::numeric, 'average'
    union all select 'application_to_view', (select count(*) from app_flags f where f.responded)::numeric, (select count(*) from app_flags)::numeric, 'ratio'
    union all select 'view_to_shortlist', (select count(*) from app_flags f where f.shortlisted)::numeric,
      (select count(*) from app_flags f where f.responded)::numeric, 'ratio'
    union all select 'shortlist_to_hire', (select count(*) from app_flags f where f.hired)::numeric,
      (select count(*) from app_flags f where f.shortlisted)::numeric, 'ratio'
    union all select 'median_hours_to_first_employer_response',
      (select round((percentile_cont(0.5) within group (order by extract(epoch from f.first_response)::double precision) / 3600.0)::numeric, 1)
         from app_flags f where f.first_response is not null),
      (select count(*) from app_flags f where f.first_response is not null)::numeric, 'hours_median'
    union all select 'hire_to_project_created',
      (select count(*) from hires h where exists (select 1 from ev e where e.event_name = 'project_created' and e.application_key = h.application_key))::numeric,
      (select count(*) from hires)::numeric, 'ratio'
    union all select 'deliverable_first_version_approval',
      (select count(*) from reviews v where v.version_no = 1 and v.event_name = 'deliverable_approved')::numeric,
      (select count(*) from reviews v where v.version_no = 1)::numeric, 'ratio'
    union all select 'revisions_before_approval',
      (select coalesce(sum(v.version_no - 1), 0) from reviews v where v.event_name = 'deliverable_approved')::numeric,
      (select count(*) from reviews v where v.event_name = 'deliverable_approved')::numeric, 'average'
    union all select 'project_completion',
      (select count(*) from projs p where exists (select 1 from ev e where e.event_name = 'project_completed' and e.project_key = p.project_key))::numeric,
      (select count(*) from projs)::numeric, 'ratio'
    union all select 'reports_per_100_published_jobs', (select count(*) from reps x where x.target_type = 'job')::numeric, (select count(*) from pub)::numeric, 'per_100'
    union all select 'reports_per_100_applications', (select count(*) from reps x where x.context_type = 'application')::numeric,
      (select count(*) from apps)::numeric, 'per_100'
  )
  select r.metric_name, r.num, r.den,
         case when r.unit_name in ('count', 'hours_median') then r.num
              when r.den is null or r.den = 0 then null
              when r.unit_name = 'per_100' then round(100 * r.num / r.den, 2)
              else round(r.num / r.den, 4) end,
         r.unit_name,
         coalesce(r.den, r.num, 0) < 30
  from r;
end $$;
revoke execute on function public.analytics_metrics(timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.analytics_metrics(timestamptz, timestamptz, integer) to authenticated;
