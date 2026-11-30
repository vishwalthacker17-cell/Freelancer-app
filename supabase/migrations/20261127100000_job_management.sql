-- Migration 16: company job management. Additive (one function body is replaced).
-- Source: docs/IMPLEMENTATION_MAP.md JP-01..JP-14, CD-02; docs/DATA_MODEL.md section 3.4, 12.
--
--  1. job_scope_revisions: append-only audit of scope changes made after applicants exist.
--  2. jobs_guard (replaced): once a job has applications its CORE terms (title, description,
--     pay, taxonomy, type, level, location) are locked, and its SCOPE terms (deliverables,
--     acceptance criteria, duration, start date, hours, tools, revision policy, deadline) can
--     only change through revise_job_scope(), which records who/what/why and tells applicants.
--  3. job_publish_issues(): the single list of missing/conflicting details (internal).
--  4. save_job_draft(): atomic create/update of a draft (or an open job without applicants)
--     with its skills; controlled skills only; remote/city consistency; idempotent create.
--  5. get_my_job() / list_my_jobs(): owner-only management reads (real application counts).
--  6. publish_job() (replaced): same contract, plus the verification gate and the issue list.
-- A company can only ever touch jobs of the company it owns; others get `not_found`.

alter type public.notification_type add value if not exists 'job_scope_changed';

-- ---------------------------------------------------------------------------
-- 1. Scope revisions (append-only)
-- ---------------------------------------------------------------------------
create table public.job_scope_revisions (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete restrict,
  revision_no int  not null check (revision_no >= 1),
  changed_by  uuid not null references public.profiles (id) on delete restrict,
  reason      text not null check (char_length(btrim(reason)) between 5 and 500),
  changes     jsonb not null check (jsonb_typeof(changes) = 'object' and changes <> '{}'::jsonb),
  created_at  timestamptz not null default now(),
  unique (job_id, revision_no)
);
alter table public.job_scope_revisions enable row level security;
create trigger job_scope_revisions_append_only before update or delete on public.job_scope_revisions
  for each row execute function public.reject_modification();

grant select on public.job_scope_revisions to authenticated;
create policy job_scope_revisions_select on public.job_scope_revisions for select to authenticated
  using (public.owns_job(job_id)
         or exists (select 1 from public.applications a where a.job_id = job_scope_revisions.job_id and a.freelancer_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- 2. Guard: lock what applicants saw
-- ---------------------------------------------------------------------------
create or replace function public.jobs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.is_privileged_session() then
    if tg_op = 'INSERT' then
      if new.state <> 'draft' or new.hires_count <> 0 or new.published_at is not null
         or new.closed_at is not null or new.filled_at is not null then
        raise exception 'jobs can only be created as drafts' using errcode = '42501';
      end if;
    else
      if new.company_id is distinct from old.company_id
         or new.state is distinct from old.state
         or new.hires_count is distinct from old.hires_count
         or new.published_at is distinct from old.published_at
         or new.closed_at is distinct from old.closed_at
         or new.filled_at is distinct from old.filled_at then
        raise exception 'protected job columns cannot be changed directly' using errcode = '42501';
      end if;
    end if;
  end if;

  -- Publication gate: applies to every caller, including server code.
  if new.state = 'open' and (tg_op = 'INSERT' or old.state is distinct from 'open') then
    if not public.company_can_publish(new.company_id) then
      raise exception 'company_not_verified' using errcode = '42501';
    end if;
    if new.deadline_at is null or new.deadline_at <= now() then
      raise exception 'deadline_must_be_in_the_future' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'UPDATE' and public.job_has_applications(old.id) then
    -- Core terms: never rewritten once someone applied (close the job and post a new one instead).
    if new.title is distinct from old.title or new.description is distinct from old.description
       or new.pay_type is distinct from old.pay_type or new.pay_structure is distinct from old.pay_structure
       or new.pay_min_paise is distinct from old.pay_min_paise or new.pay_max_paise is distinct from old.pay_max_paise
       or new.industry_id is distinct from old.industry_id or new.role_id is distinct from old.role_id
       or new.job_type is distinct from old.job_type or new.experience_level is distinct from old.experience_level
       or new.city is distinct from old.city or new.is_remote is distinct from old.is_remote then
      raise exception 'job terms are locked once applications exist' using errcode = '42501';
    end if;
    -- Scope terms: only through revise_job_scope(), which records the change.
    if (new.deliverables is distinct from old.deliverables
        or new.acceptance_criteria is distinct from old.acceptance_criteria
        or new.duration_text is distinct from old.duration_text
        or new.start_date is distinct from old.start_date
        or new.working_hours_text is distinct from old.working_hours_text
        or new.tools is distinct from old.tools
        or new.revision_policy is distinct from old.revision_policy
        or new.deadline_at is distinct from old.deadline_at)
       and coalesce(current_setting('app.job_revision', true), '') <> '1' then
      raise exception 'job scope changes must be recorded as a revision' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Missing / conflicting details (internal helper)
-- ---------------------------------------------------------------------------
create function public.job_publish_issues(p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  j  public.jobs%rowtype;
  r  jsonb := '[]'::jsonb;
  n  int;
begin
  select * into j from public.jobs where id = p_job;
  if not found then return r; end if;
  if j.title is null or char_length(btrim(j.title)) < 5 then
    r := r || jsonb_build_array(jsonb_build_object('field', 'title', 'message', 'Give the job a title of at least 5 characters.'));
  end if;
  if j.description is null or char_length(j.description) < 50 then
    r := r || jsonb_build_array(jsonb_build_object('field', 'description', 'message', 'Describe the work in at least 50 characters.'));
  end if;
  if j.deliverables is null or char_length(btrim(j.deliverables)) < 10 then
    r := r || jsonb_build_array(jsonb_build_object('field', 'deliverables', 'message', 'Say what will be delivered (at least 10 characters).'));
  end if;
  if j.industry_id is null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'industry_id', 'message', 'Choose an industry.'));
  end if;
  if j.role_id is null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'role_id', 'message', 'Choose a role in that industry.'));
  end if;
  select count(*) into n from public.job_skills js where js.job_id = p_job and js.requirement = 'required';
  if n = 0 then
    r := r || jsonb_build_array(jsonb_build_object('field', 'skills', 'message', 'Choose at least one required skill from the list.'));
  end if;
  if j.experience_level is null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'experience_level', 'message', 'Choose an experience level.'));
  end if;
  if j.job_type is null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'job_type', 'message', 'Choose a job type.'));
  end if;
  if j.pay_type is null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'pay_type', 'message', 'Choose how the pay is counted (per project, hour or month).'));
  end if;
  if j.pay_structure is null or j.pay_min_paise is null or j.pay_min_paise <= 0 then
    r := r || jsonb_build_array(jsonb_build_object('field', 'pay', 'message', 'Enter a pay amount greater than zero.'));
  elsif j.pay_structure = 'range' and (j.pay_max_paise is null or j.pay_max_paise < j.pay_min_paise) then
    r := r || jsonb_build_array(jsonb_build_object('field', 'pay', 'message', 'The highest pay must not be lower than the lowest pay.'));
  end if;
  if j.is_remote and j.city is not null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'location', 'message', 'A remote job should not also name a city. Choose one.'));
  elsif not j.is_remote and j.city is null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'location', 'message', 'Enter a city, or mark the job as remote.'));
  end if;
  if j.deadline_at is null then
    r := r || jsonb_build_array(jsonb_build_object('field', 'deadline_at', 'message', 'Set the last date to apply.'));
  elsif j.deadline_at <= now() then
    r := r || jsonb_build_array(jsonb_build_object('field', 'deadline_at', 'message', 'The application deadline must be in the future.'));
  end if;
  return r;
end $$;
revoke execute on function public.job_publish_issues(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Draft save (create or update), skills included
-- ---------------------------------------------------------------------------
create function public.save_job_draft(
  p_job_id uuid, p_data jsonb, p_required uuid[] default null, p_preferred uuid[] default null,
  p_client_request_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_company uuid;
  v_job     public.jobs%rowtype;
  v_id      uuid;
  v_remote  boolean;
  v_city    text;
  v_cur_req uuid[];
  v_cur_pref uuid[];
begin
  if v_uid is null or public.auth_role() is distinct from 'company' then
    raise exception 'only_companies_can_post' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  if p_required is not null and p_preferred is not null and p_required && p_preferred then
    raise exception 'skill_conflict' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_required), 0) + coalesce(cardinality(p_preferred), 0) > 20 then
    raise exception 'profile_item_limit' using errcode = '23514';
  end if;

  select c.id into v_company from public.companies c where c.owner_id = v_uid;
  if v_company is null then
    raise exception 'only_companies_can_post' using errcode = '42501';
  end if;

  if p_job_id is null then
    -- Idempotent create: a retried request returns the same draft.
    if p_client_request_id is not null then
      select j.id into v_id from public.jobs j where j.company_id = v_company and j.client_request_id = p_client_request_id;
      if v_id is not null then return v_id; end if;
    end if;
    if nullif(btrim(p_data ->> 'title'), '') is null then
      raise exception 'title_required' using errcode = '23514';
    end if;
    insert into public.jobs (company_id, title, client_request_id)
    values (v_company, btrim(p_data ->> 'title'), p_client_request_id)
    returning id into v_id;
  else
    v_id := p_job_id;
  end if;

  select * into v_job from public.jobs where id = v_id for update;
  if not found or not public.owns_company(v_job.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_job.state not in ('draft', 'open') then
    raise exception 'invalid_state' using errcode = '23514';
  end if;

  v_remote := case when p_data ? 'is_remote' then coalesce((p_data ->> 'is_remote')::boolean, false) else v_job.is_remote end;
  v_city   := case when p_data ? 'city' then nullif(btrim(p_data ->> 'city'), '') else v_job.city end;
  if v_remote and v_city is not null then
    raise exception 'remote_city_conflict' using errcode = '23514';
  end if;

  update public.jobs set
    title               = case when p_data ? 'title' then btrim(p_data ->> 'title') else title end,
    description         = case when p_data ? 'description' then nullif(btrim(p_data ->> 'description'), '') else description end,
    deliverables        = case when p_data ? 'deliverables' then nullif(btrim(p_data ->> 'deliverables'), '') else deliverables end,
    acceptance_criteria = case when p_data ? 'acceptance_criteria' then nullif(btrim(p_data ->> 'acceptance_criteria'), '') else acceptance_criteria end,
    industry_id         = case when p_data ? 'industry_id' then (p_data ->> 'industry_id')::smallint else industry_id end,
    role_id             = case when p_data ? 'role_id' then (p_data ->> 'role_id')::smallint else role_id end,
    experience_level    = case when p_data ? 'experience_level' then (p_data ->> 'experience_level')::public.experience_level else experience_level end,
    job_type            = case when p_data ? 'job_type' then (p_data ->> 'job_type')::public.job_type else job_type end,
    pay_type            = case when p_data ? 'pay_type' then (p_data ->> 'pay_type')::public.pay_type else pay_type end,
    pay_structure       = case when p_data ? 'pay_structure' then (p_data ->> 'pay_structure')::public.pay_structure else pay_structure end,
    pay_min_paise       = case when p_data ? 'pay_min_paise' then (p_data ->> 'pay_min_paise')::bigint else pay_min_paise end,
    pay_max_paise       = case when p_data ? 'pay_max_paise' then (p_data ->> 'pay_max_paise')::bigint else pay_max_paise end,
    city                = v_city,
    is_remote           = v_remote,
    deadline_at         = case when p_data ? 'deadline_at' then (p_data ->> 'deadline_at')::timestamptz else deadline_at end,
    start_date          = case when p_data ? 'start_date' then (p_data ->> 'start_date')::date else start_date end,
    duration_text       = case when p_data ? 'duration_text' then nullif(btrim(p_data ->> 'duration_text'), '') else duration_text end,
    working_hours_text  = case when p_data ? 'working_hours_text' then nullif(btrim(p_data ->> 'working_hours_text'), '') else working_hours_text end,
    tools               = case when p_data ? 'tools' then coalesce(array(select jsonb_array_elements_text(p_data -> 'tools')), '{}') else tools end,
    revision_policy     = case when p_data ? 'revision_policy' then nullif(btrim(p_data ->> 'revision_policy'), '') else revision_policy end,
    openings            = case when p_data ? 'openings' then (p_data ->> 'openings')::smallint else openings end
  where id = v_id;  -- jobs_guard re-checks locks for jobs that already have applications

  if p_required is not null or p_preferred is not null then
    select coalesce(array_agg(skill_id order by skill_id) filter (where requirement = 'required'), '{}'),
           coalesce(array_agg(skill_id order by skill_id) filter (where requirement = 'preferred'), '{}')
      into v_cur_req, v_cur_pref from public.job_skills where job_id = v_id;
    if public.job_has_applications(v_id)
       and ((p_required is not null and (select array_agg(x order by x) from unnest(p_required) x) is distinct from nullif(v_cur_req, '{}'))
         or (p_preferred is not null and (select array_agg(x order by x) from unnest(p_preferred) x) is distinct from nullif(v_cur_pref, '{}'))) then
      raise exception 'job terms are locked once applications exist' using errcode = '42501';
    end if;
    if p_required is not null then
      delete from public.job_skills where job_id = v_id and requirement = 'required' and not (skill_id = any (p_required));
      insert into public.job_skills (job_id, skill_id, requirement)
        select v_id, s, 'required' from unnest(p_required) s
        on conflict (job_id, skill_id) do update set requirement = 'required';
    end if;
    if p_preferred is not null then
      delete from public.job_skills where job_id = v_id and requirement = 'preferred' and not (skill_id = any (p_preferred));
      insert into public.job_skills (job_id, skill_id, requirement)
        select v_id, s, 'preferred' from unnest(p_preferred) s
        on conflict (job_id, skill_id) do update set requirement = 'preferred';
    end if;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Owner reads
-- ---------------------------------------------------------------------------
create function public.get_my_job(p_job_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  j public.jobs%rowtype;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'company' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into j from public.jobs where id = p_job_id;
  if not found or not public.owns_company(j.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'job', jsonb_build_object(
      'id', j.id, 'state', j.state, 'title', j.title, 'description', j.description, 'deliverables', j.deliverables,
      'acceptance_criteria', j.acceptance_criteria, 'industry_id', j.industry_id, 'role_id', j.role_id,
      'experience_level', j.experience_level, 'job_type', j.job_type, 'pay_type', j.pay_type,
      'pay_structure', j.pay_structure, 'pay_min_paise', j.pay_min_paise, 'pay_max_paise', j.pay_max_paise,
      'city', j.city, 'is_remote', j.is_remote, 'deadline_at', j.deadline_at, 'start_date', j.start_date,
      'duration_text', j.duration_text, 'working_hours_text', j.working_hours_text, 'tools', to_jsonb(j.tools),
      'revision_policy', j.revision_policy, 'openings', j.openings, 'hires_count', j.hires_count,
      'published_at', j.published_at, 'closed_at', j.closed_at, 'filled_at', j.filled_at, 'created_at', j.created_at),
    'company_name', (select c.name from public.companies c where c.id = j.company_id),
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object('skill_id', s.id, 'name', s.name, 'requirement', js.requirement,
                                          'category', ind.name)
                       order by js.requirement, s.name)
      from public.job_skills js join public.skills s on s.id = js.skill_id
      left join public.industries ind on ind.id = s.industry_id
      where js.job_id = j.id), '[]'::jsonb),
    'application_count', (select count(*) from public.applications a where a.job_id = j.id),
    'terms_locked', public.job_has_applications(j.id),
    'accepting_applications', j.state = 'open' and j.deadline_at > now(),
    'can_publish', public.company_can_publish(j.company_id),
    'issues', case when j.state = 'draft' then public.job_publish_issues(j.id) else '[]'::jsonb end,
    'revisions', coalesce((
      select jsonb_agg(jsonb_build_object('revision_no', r.revision_no, 'reason', r.reason, 'changes', r.changes, 'at', r.created_at)
                       order by r.revision_no)
      from public.job_scope_revisions r where r.job_id = j.id), '[]'::jsonb));
end $$;

create function public.list_my_jobs(
  p_state public.job_state default null, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_company uuid;
  v_limit   int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_off     int := greatest(coalesce(p_offset, 0), 0);
  v_total   int;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'company' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select c.id into v_company from public.companies c where c.owner_id = auth.uid();
  if v_company is null then
    return jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'has_more', false,
                              'counts', jsonb_build_object('draft', 0, 'open', 0, 'closed', 0, 'filled', 0));
  end if;
  select count(*) into v_total from public.jobs j
   where j.company_id = v_company and j.archived_at is null and (p_state is null or j.state = p_state);
  return jsonb_build_object(
    'total', v_total,
    'has_more', v_off + v_limit < v_total,
    'counts', jsonb_build_object(
      'draft',  (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'draft'),
      'open',   (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'open'),
      'closed', (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'closed'),
      'filled', (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'filled')),
    'items', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc, t.id)
      from (
        select j.id, j.title, j.state, j.deadline_at, j.published_at, j.created_at, j.city, j.is_remote,
               j.pay_type, j.pay_structure, j.pay_min_paise, j.pay_max_paise, j.openings, j.hires_count,
               (select count(*) from public.applications a where a.job_id = j.id) as application_count,
               (j.state = 'open' and j.deadline_at > now()) as accepting_applications
        from public.jobs j
        where j.company_id = v_company and j.archived_at is null and (p_state is null or j.state = p_state)
        order by j.created_at desc, j.id
        limit v_limit offset v_off) t), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- 6. Recorded scope revisions (jobs that already have applicants)
-- ---------------------------------------------------------------------------
create function public.revise_job_scope(p_job_id uuid, p_changes jsonb, p_reason text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  j       public.jobs%rowtype;
  v_diff  jsonb := '{}'::jsonb;
  v_no    int;
  v_rev   uuid;
  k       text;
  v_new   text;
  v_old   text;
  v_tools text[];
begin
  if auth.uid() is null or public.auth_role() is distinct from 'company' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into j from public.jobs where id = p_job_id for update;
  if not found or not public.owns_company(j.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if j.state <> 'open' then
    raise exception 'invalid_state' using errcode = '23514';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_changes) loop
    if k not in ('deliverables', 'acceptance_criteria', 'duration_text', 'start_date', 'working_hours_text', 'tools', 'revision_policy', 'deadline_at') then
      raise exception 'field_not_revisable' using errcode = '22023';
    end if;
  end loop;

  -- Compare and record old -> new for every field that really changes.
  if p_changes ? 'deliverables' then
    v_new := nullif(btrim(p_changes ->> 'deliverables'), '');
    if v_new is null or char_length(v_new) < 10 then raise exception 'job_incomplete' using errcode = '23514'; end if;
    if v_new is distinct from j.deliverables then v_diff := v_diff || jsonb_build_object('deliverables', jsonb_build_object('from', j.deliverables, 'to', v_new)); end if;
  end if;
  if p_changes ? 'acceptance_criteria' then
    v_new := nullif(btrim(p_changes ->> 'acceptance_criteria'), '');
    if v_new is distinct from j.acceptance_criteria then v_diff := v_diff || jsonb_build_object('acceptance_criteria', jsonb_build_object('from', j.acceptance_criteria, 'to', v_new)); end if;
  end if;
  if p_changes ? 'duration_text' then
    v_new := nullif(btrim(p_changes ->> 'duration_text'), '');
    if v_new is distinct from j.duration_text then v_diff := v_diff || jsonb_build_object('duration_text', jsonb_build_object('from', j.duration_text, 'to', v_new)); end if;
  end if;
  if p_changes ? 'working_hours_text' then
    v_new := nullif(btrim(p_changes ->> 'working_hours_text'), '');
    if v_new is distinct from j.working_hours_text then v_diff := v_diff || jsonb_build_object('working_hours_text', jsonb_build_object('from', j.working_hours_text, 'to', v_new)); end if;
  end if;
  if p_changes ? 'revision_policy' then
    v_new := nullif(btrim(p_changes ->> 'revision_policy'), '');
    if v_new is distinct from j.revision_policy then v_diff := v_diff || jsonb_build_object('revision_policy', jsonb_build_object('from', j.revision_policy, 'to', v_new)); end if;
  end if;
  if p_changes ? 'start_date' then
    v_new := (p_changes ->> 'start_date')::date::text;
    v_old := j.start_date::text;
    if v_new is distinct from v_old then v_diff := v_diff || jsonb_build_object('start_date', jsonb_build_object('from', v_old, 'to', v_new)); end if;
  end if;
  if p_changes ? 'tools' then
    v_tools := coalesce(array(select jsonb_array_elements_text(p_changes -> 'tools')), '{}');
    if v_tools is distinct from j.tools then v_diff := v_diff || jsonb_build_object('tools', jsonb_build_object('from', to_jsonb(j.tools), 'to', to_jsonb(v_tools))); end if;
  end if;
  if p_changes ? 'deadline_at' then
    -- extending is allowed; shortening would take away time applicants were promised
    if (p_changes ->> 'deadline_at')::timestamptz < j.deadline_at then raise exception 'deadline_cannot_be_shortened' using errcode = '23514'; end if;
    if (p_changes ->> 'deadline_at')::timestamptz <= now() then raise exception 'deadline_must_be_in_the_future' using errcode = '23514'; end if;
    if (p_changes ->> 'deadline_at')::timestamptz is distinct from j.deadline_at then
      v_diff := v_diff || jsonb_build_object('deadline_at', jsonb_build_object('from', j.deadline_at, 'to', (p_changes ->> 'deadline_at')::timestamptz));
    end if;
  end if;
  if v_diff = '{}'::jsonb then
    raise exception 'no_changes' using errcode = '22023';
  end if;

  perform set_config('app.job_revision', '1', true);
  update public.jobs set
    deliverables        = case when v_diff ? 'deliverables' then v_diff -> 'deliverables' ->> 'to' else deliverables end,
    acceptance_criteria = case when v_diff ? 'acceptance_criteria' then v_diff -> 'acceptance_criteria' ->> 'to' else acceptance_criteria end,
    duration_text       = case when v_diff ? 'duration_text' then v_diff -> 'duration_text' ->> 'to' else duration_text end,
    working_hours_text  = case when v_diff ? 'working_hours_text' then v_diff -> 'working_hours_text' ->> 'to' else working_hours_text end,
    revision_policy     = case when v_diff ? 'revision_policy' then v_diff -> 'revision_policy' ->> 'to' else revision_policy end,
    start_date          = case when v_diff ? 'start_date' then (v_diff -> 'start_date' ->> 'to')::date else start_date end,
    tools               = case when v_diff ? 'tools' then v_tools else tools end,
    deadline_at         = case when v_diff ? 'deadline_at' then (v_diff -> 'deadline_at' ->> 'to')::timestamptz else deadline_at end
  where id = p_job_id;
  perform set_config('app.job_revision', '', true);

  select coalesce(max(revision_no), 0) + 1 into v_no from public.job_scope_revisions where job_id = p_job_id;
  insert into public.job_scope_revisions (job_id, revision_no, changed_by, reason, changes)
  values (p_job_id, v_no, auth.uid(), btrim(p_reason), v_diff) returning id into v_rev;

  perform public.notify(a.freelancer_id, 'job_scope_changed', 'Job details updated',
    'The company updated the scope of "' || j.title || '"', '/freelancer/offers/' || a.id, 'job', p_job_id,
    'job_rev:' || v_rev)
  from public.applications a
  where a.job_id = p_job_id and a.status in ('applied', 'viewed', 'shortlisted');
  return v_no;
end $$;

-- ---------------------------------------------------------------------------
-- 7. publish_job: same contract, friendlier gate and issue list
-- ---------------------------------------------------------------------------
create or replace function public.publish_job(p_job_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not public.owns_company(v_job.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_job.state <> 'draft' then
    raise exception 'invalid_state' using errcode = '23514';
  end if;
  if not exists (select 1 from public.job_skills js where js.job_id = p_job_id and js.requirement = 'required') then
    raise exception 'required_skill_missing' using errcode = '23514';
  end if;
  if not public.company_can_publish(v_job.company_id) then
    raise exception 'company_not_verified' using errcode = '42501';
  end if;
  if public.job_publish_issues(p_job_id) <> '[]'::jsonb then
    raise exception 'job_incomplete' using errcode = '23514';
  end if;

  update public.jobs set state = 'open', published_at = now() where id = p_job_id;

  insert into public.notifications (recipient_id, type, title, body, route, entity_type, entity_id, dedupe_key)
  select distinct fi.freelancer_id, 'new_matching_job'::public.notification_type, 'New job matches your interests',
         left(v_job.title, 150), '/freelancer/jobs/' || p_job_id, 'job', p_job_id, 'matching_job:' || p_job_id
  from public.freelancer_interests fi
  where fi.industry_id = v_job.industry_id and (fi.role_id is null or fi.role_id = v_job.role_id)
  limit 500
  on conflict (recipient_id, dedupe_key) do nothing;
end $$;

grant execute on function public.save_job_draft(uuid, jsonb, uuid[], uuid[], uuid) to authenticated;
grant execute on function public.get_my_job(uuid) to authenticated;
grant execute on function public.list_my_jobs(public.job_state, int, int) to authenticated;
grant execute on function public.revise_job_scope(uuid, jsonb, text) to authenticated;
