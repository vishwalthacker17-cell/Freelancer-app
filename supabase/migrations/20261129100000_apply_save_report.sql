-- Migration 18: apply flow support, saved jobs, job reports, "Job Offers". Additive;
-- apply_to_job() and get_job_detail() are replaced (same contracts, safer/richer).
-- Source: PRD apply flow; docs/IMPLEMENTATION_MAP.md AR-*, SJ-*; blueprint 3.4.
--
--  * application_preview(job): the checks of the apply flow in ONE place for the UI
--    (open + deadline, duplicate, PAN policy, CV, profile) plus the exact CV and snapshot
--    that WOULD be sent. apply_to_job() re-checks everything at submission time.
--  * apply_to_job(): unchanged rules; additionally refuses an incomplete profile
--    (`profile_incomplete`) instead of failing on a null snapshot. The status is always
--    "applied", set by the server; clients cannot write applications at all.
--  * saved_jobs + save_job()/unsave_job()/list_saved_jobs(): own rows only; only OPEN,
--    unexpired jobs can be saved; older saves stay visible with an honest Closed/Expired label.
--  * job_reports + report_job(): a freelancer reports a job they can see; one report per
--    person per job; only the reporter (and admins) can read it.
--  * list_my_applications()/get_my_application(): the freelancer's own Job Offers.

-- ---------------------------------------------------------------------------
-- Saved jobs
-- ---------------------------------------------------------------------------
create table public.saved_jobs (
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  job_id        uuid not null references public.jobs (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (freelancer_id, job_id)
);
create index saved_jobs_owner_idx on public.saved_jobs (freelancer_id, created_at desc);
alter table public.saved_jobs enable row level security;
grant select on public.saved_jobs to authenticated; -- writes go through save_job / unsave_job
create policy saved_jobs_select_own on public.saved_jobs for select to authenticated
  using (freelancer_id = (select auth.uid()));

create function public.save_job(p_job_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_save' using errcode = '42501';
  end if;
  if not exists (select 1 from public.jobs j where j.id = p_job_id and j.state = 'open' and j.deadline_at > now()) then
    raise exception 'job_not_open' using errcode = '23514';
  end if;
  if not exists (select 1 from public.saved_jobs s where s.freelancer_id = v_uid and s.job_id = p_job_id)
     and (select count(*) from public.saved_jobs s where s.freelancer_id = v_uid) >= 200 then
    raise exception 'saved_jobs_limit' using errcode = '23514';
  end if;
  insert into public.saved_jobs (freelancer_id, job_id) values (v_uid, p_job_id) on conflict do nothing;
end $$;

create function public.unsave_job(p_job_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_save' using errcode = '42501';
  end if;
  delete from public.saved_jobs where freelancer_id = auth.uid() and job_id = p_job_id;
end $$;

-- The caller's saved jobs, newest save first. Closed/filled/expired jobs stay listed with an honest label.
create function public.list_saved_jobs(p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_off   int := greatest(coalesce(p_offset, 0), 0);
  v_total int;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select count(*) into v_total from public.saved_jobs s where s.freelancer_id = v_uid;
  return jsonb_build_object(
    'total', v_total, 'has_more', v_off + v_limit < v_total,
    'items', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.saved_at desc, t.id)
      from (
        select j.id, j.title, c.name as company_name, public.company_badge(j.company_id) as company_badge,
               j.pay_type, j.pay_structure, j.pay_min_paise, j.pay_max_paise, j.city, j.is_remote, j.job_type,
               j.experience_level, j.deadline_at, s.created_at as saved_at,
               case when j.state = 'open' and j.deadline_at > now() then 'open'
                    when j.state = 'open' then 'expired' else j.state::text end as availability,
               exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = v_uid) as applied,
               coalesce((select jsonb_agg(x.name order by x.name)
                         from (select sk.name from public.job_skills js join public.skills sk on sk.id = js.skill_id
                               where js.job_id = j.id and js.requirement = 'required' order by sk.name limit 3) x), '[]'::jsonb) as skills
        from public.saved_jobs s
        join public.jobs j on j.id = s.job_id
        join public.companies c on c.id = j.company_id
        where s.freelancer_id = v_uid
        order by s.created_at desc, j.id
        limit v_limit offset v_off) t), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- Job reports
-- ---------------------------------------------------------------------------
create table public.job_reports (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason      text not null check (reason in ('misleading', 'inappropriate', 'discriminatory', 'spam_or_duplicate', 'other')),
  details     text check (char_length(details) <= 500),
  status      text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at  timestamptz not null default now(),
  unique (job_id, reporter_id)
);
create index job_reports_open_idx on public.job_reports (status, created_at desc);
alter table public.job_reports enable row level security;
grant select on public.job_reports to authenticated;
create policy job_reports_select on public.job_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());

create function public.report_job(p_job_id uuid, p_reason text, p_details text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_report' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('misleading', 'inappropriate', 'discriminatory', 'spam_or_duplicate', 'other') then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  -- only a job the caller can actually see (open, or one they applied to)
  if not exists (select 1 from public.jobs j where j.id = p_job_id
                 and ((j.state = 'open' and j.deadline_at > now())
                      or exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = v_uid))) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  begin
    insert into public.job_reports (job_id, reporter_id, reason, details)
    values (p_job_id, v_uid, p_reason, nullif(left(btrim(coalesce(p_details, '')), 500), ''));
  exception when unique_violation then
    raise exception 'already_reported' using errcode = '23505';
  end;
  insert into public.audit_events (actor_id, action, entity_type, entity_id) values (v_uid, 'job_reported', 'job', p_job_id);
end $$;

-- ---------------------------------------------------------------------------
-- Apply: preview of exactly what would be sent, and the eligibility checks
-- ---------------------------------------------------------------------------
create function public.application_preview(p_job_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  j         public.jobs%rowtype;
  v_block   jsonb := '[]'::jsonb;
  v_snap    jsonb;
  v_cv      public.cv_versions%rowtype;
  v_vstate  text;
  v_vdemo   boolean;
  v_req     boolean;
  v_ok      boolean;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into j from public.jobs where id = p_job_id
    and ((state = 'open' and deadline_at > now())
         or exists (select 1 from public.applications a where a.job_id = jobs.id and a.freelancer_id = v_uid));
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if j.state <> 'open' then
    v_block := v_block || jsonb_build_array(jsonb_build_object('code', 'job_closed', 'message', 'This job is no longer open for applications.'));
  elsif j.deadline_at is null or j.deadline_at <= now() then
    v_block := v_block || jsonb_build_array(jsonb_build_object('code', 'job_expired', 'message', 'The application deadline for this job has passed.'));
  end if;
  if exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = v_uid) then
    v_block := v_block || jsonb_build_array(jsonb_build_object('code', 'already_applied', 'message', 'You have already applied to this job.'));
  end if;

  select v.state::text, v.is_demo into v_vstate, v_vdemo from public.freelancer_verifications v where v.freelancer_id = v_uid;
  v_req := public.app_setting('require_pan_verified_to_apply') = 'true'::jsonb;
  v_ok := (v_vstate = 'verified' and not coalesce(v_vdemo, false))
       or (v_vstate = 'demo_verified' and coalesce(v_vdemo, false)
           and public.app_setting('environment') is distinct from '"production"'::jsonb
           and public.app_setting('allow_demo_verification') = 'true'::jsonb);
  if v_req and not v_ok then
    v_block := v_block || jsonb_build_array(jsonb_build_object('code', 'verification_required', 'message', 'Complete your PAN verification step before applying.'));
  end if;

  select cv.* into v_cv from public.freelancer_private pr
    join public.cv_versions cv on cv.id = pr.current_cv_version_id and cv.hidden_at is null
    where pr.freelancer_id = v_uid;
  if v_cv.id is null then
    v_block := v_block || jsonb_build_array(jsonb_build_object('code', 'cv_required', 'message', 'Add a CV to your profile before applying.'));
  end if;

  v_snap := public.build_application_snapshot(v_uid);
  if v_snap is null then
    v_block := v_block || jsonb_build_array(jsonb_build_object('code', 'profile_incomplete', 'message', 'Finish your profile details before applying.'));
  end if;

  return jsonb_build_object(
    'eligible', v_block = '[]'::jsonb,
    'blockers', v_block,
    'job', jsonb_build_object('id', j.id, 'title', j.title, 'state', j.state,
                              'company_name', (select c.name from public.companies c where c.id = j.company_id)),
    'cv', case when v_cv.id is null then null else jsonb_build_object(
            'id', v_cv.id, 'original_name', v_cv.original_name, 'size_bytes', v_cv.size_bytes, 'uploaded_at', v_cv.created_at) end,
    'snapshot', v_snap,
    'note_max', 1000,
    'verification', jsonb_build_object('required', v_req, 'state', coalesce(v_vstate, 'not_started'), 'satisfied', v_ok));
end $$;

-- Submission: every rule is re-checked here, against the authoritative rows, at submit time.
create or replace function public.apply_to_job(p_job_id uuid, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_job      public.jobs%rowtype;
  v_cv       uuid;
  v_app      uuid;
  v_owner    uuid;
  v_snapshot jsonb;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_apply' using errcode = '42501';
  end if;

  select * into v_job from public.jobs where id = p_job_id for share;
  if not found then
    raise exception 'job_not_found' using errcode = 'P0002';
  end if;
  if v_job.state <> 'open' or v_job.deadline_at is null or v_job.deadline_at <= now() then
    raise exception 'job_not_open' using errcode = '23514';
  end if;

  if public.app_setting('require_pan_verified_to_apply') = 'true'::jsonb and not exists (
    select 1 from public.freelancer_verifications v
    where v.freelancer_id = v_uid
      and ((v.state = 'verified' and not v.is_demo)
        or (v.state = 'demo_verified' and v.is_demo
            and public.app_setting('environment') is distinct from '"production"'::jsonb
            and public.app_setting('allow_demo_verification') = 'true'::jsonb))) then
    raise exception 'verification_required' using errcode = '42501';
  end if;

  select pr.current_cv_version_id into v_cv
  from public.freelancer_private pr
  join public.cv_versions cv on cv.id = pr.current_cv_version_id and cv.hidden_at is null
  where pr.freelancer_id = v_uid;
  if v_cv is null then
    raise exception 'cv_required' using errcode = '23514';
  end if;

  v_snapshot := public.build_application_snapshot(v_uid);
  if v_snapshot is null then
    raise exception 'profile_incomplete' using errcode = '23514';
  end if;

  insert into public.applications (job_id, freelancer_id, note, cv_version_id)
  values (p_job_id, v_uid, nullif(btrim(p_note), ''), v_cv)
  on conflict (job_id, freelancer_id) do nothing
  returning id into v_app;
  if v_app is null then
    raise exception 'already_applied' using errcode = '23505';
  end if;

  insert into public.application_snapshots (application_id, snapshot) values (v_app, v_snapshot);

  select c.owner_id into v_owner from public.companies c where c.id = v_job.company_id;
  perform public.notify(v_owner, 'new_application', 'New application', 'A freelancer applied to "' || v_job.title || '"',
    '/company/jobs/' || p_job_id || '/applicants/' || v_app, 'application', v_app, 'new_application:' || v_app);
  return v_app;
end $$;

-- ---------------------------------------------------------------------------
-- Job Offers (the freelancer's own applications)
-- ---------------------------------------------------------------------------
create function public.list_my_applications(p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_off   int := greatest(coalesce(p_offset, 0), 0);
  v_total int;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select count(*) into v_total from public.applications a where a.freelancer_id = v_uid;
  return jsonb_build_object(
    'total', v_total, 'has_more', v_off + v_limit < v_total,
    'items', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.applied_at desc, t.id)
      from (
        select a.id, a.status, a.created_at as applied_at, a.viewed_at, a.decided_at,
               j.id as job_id, j.title as job_title, (j.state = 'open' and j.deadline_at > now()) as job_open,
               c.name as company_name, public.company_badge(j.company_id) as company_badge,
               (select h.reason from public.application_status_history h
                where h.application_id = a.id and h.to_status = a.status and h.reason is not null
                order by h.created_at desc limit 1) as last_reason,
               (select p.id from public.projects p where p.application_id = a.id) as project_id
        from public.applications a
        join public.jobs j on j.id = a.job_id
        join public.companies c on c.id = j.company_id
        where a.freelancer_id = v_uid
        order by a.created_at desc, a.id
        limit v_limit offset v_off) t), '[]'::jsonb));
end $$;

create function public.get_my_application(p_application_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  a      public.applications%rowtype;
  j      public.jobs%rowtype;
  v_snap jsonb;
  v_cv   public.cv_versions%rowtype;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into a from public.applications where id = p_application_id and freelancer_id = v_uid;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into j from public.jobs where id = a.job_id;
  select snapshot into v_snap from public.application_snapshots where application_id = a.id;
  select * into v_cv from public.cv_versions where id = a.cv_version_id;
  return jsonb_build_object(
    'application', jsonb_build_object('id', a.id, 'status', a.status, 'note', a.note, 'applied_at', a.created_at,
                                      'viewed_at', a.viewed_at, 'decided_at', a.decided_at,
                                      'project_id', (select p.id from public.projects p where p.application_id = a.id)),
    'job', jsonb_build_object('id', j.id, 'title', j.title, 'state', j.state, 'accepting', j.state = 'open' and j.deadline_at > now()),
    'company', (select jsonb_build_object('id', c.id, 'name', c.name, 'badge', public.company_badge(c.id)) from public.companies c where c.id = j.company_id),
    'cv', jsonb_build_object('original_name', v_cv.original_name, 'uploaded_at', v_cv.created_at),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status, 'reason', h.reason, 'at', h.created_at) order by h.created_at)
      from public.application_status_history h where h.application_id = a.id), '[]'::jsonb),
    'sent', jsonb_build_object(
      'headline', v_snap ->> 'headline', 'city', v_snap ->> 'city',
      'skills', coalesce((select jsonb_agg(s ->> 'name') from jsonb_array_elements(coalesce(v_snap -> 'skills', '[]'::jsonb)) s), '[]'::jsonb),
      'experience', coalesce((select jsonb_agg(e ->> 'title') from jsonb_array_elements(coalesce(v_snap -> 'experience', '[]'::jsonb)) e), '[]'::jsonb),
      'portfolio', coalesce((select jsonb_agg(p ->> 'title') from jsonb_array_elements(coalesce(v_snap -> 'portfolio', '[]'::jsonb)) p), '[]'::jsonb),
      'phone_shared', coalesce(v_snap -> 'contact' ->> 'phone', '') <> ''));
end $$;

-- ---------------------------------------------------------------------------
-- Job detail: now also says whether the caller saved the job
-- ---------------------------------------------------------------------------
create or replace function public.get_job_detail(p_job_id uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  j public.jobs%rowtype;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into j from public.jobs where id = p_job_id; -- row-level security: open jobs, or jobs the caller applied to
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'job', jsonb_build_object(
      'id', j.id, 'state', j.state, 'title', j.title, 'description', j.description, 'deliverables', j.deliverables,
      'acceptance_criteria', j.acceptance_criteria, 'tools', to_jsonb(j.tools), 'revision_policy', j.revision_policy,
      'start_date', j.start_date, 'duration_text', j.duration_text, 'working_hours_text', j.working_hours_text,
      'experience_level', j.experience_level, 'job_type', j.job_type, 'pay_type', j.pay_type, 'pay_structure', j.pay_structure,
      'pay_min_paise', j.pay_min_paise, 'pay_max_paise', j.pay_max_paise, 'city', j.city, 'is_remote', j.is_remote,
      'deadline_at', j.deadline_at, 'published_at', j.published_at,
      'industry', (select i.name from public.industries i where i.id = j.industry_id),
      'role', (select r.name from public.job_roles r where r.id = j.role_id)),
    'company', (select jsonb_build_object('id', cp.id, 'name', cp.name, 'description', cp.description, 'website', cp.website,
                                          'city', cp.business_city, 'badge', cp.verification_badge)
                from public.company_public cp where cp.id = j.company_id),
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object('name', s.name, 'requirement', js.requirement, 'category', ind.name)
                       order by js.requirement, s.name)
      from public.job_skills js join public.skills s on s.id = js.skill_id
      left join public.industries ind on ind.id = s.industry_id
      where js.job_id = j.id), '[]'::jsonb),
    'accepting_applications', j.state = 'open' and j.deadline_at > now(),
    'applied', exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = auth.uid()),
    'application_id', (select a.id from public.applications a where a.job_id = j.id and a.freelancer_id = auth.uid()),
    'saved', exists (select 1 from public.saved_jobs s where s.job_id = j.id and s.freelancer_id = auth.uid()),
    'revisions', coalesce((
      select jsonb_agg(jsonb_build_object('revision_no', r.revision_no, 'reason', r.reason, 'changes', r.changes, 'at', r.created_at)
                       order by r.revision_no)
      from public.job_scope_revisions r where r.job_id = j.id), '[]'::jsonb));
end $$;

grant execute on function public.save_job(uuid) to authenticated;
grant execute on function public.unsave_job(uuid) to authenticated;
grant execute on function public.list_saved_jobs(int, int) to authenticated;
grant execute on function public.report_job(uuid, text, text) to authenticated;
grant execute on function public.application_preview(uuid) to authenticated;
grant execute on function public.list_my_applications(int, int) to authenticated;
grant execute on function public.get_my_application(uuid) to authenticated;
