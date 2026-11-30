-- Migration 04: jobs, applications (+ immutable snapshots, history, private notes)
-- and the minimal `projects` table so that hiring is atomic from day one.
-- Source: docs/DATA_MODEL.md sections 3.4, 3.5, 7, 9, 12.
--
-- Design note: drafts may be incomplete (the posting wizard saves progress).
-- The CHECK `jobs_complete_when_not_draft` guarantees that anything open,
-- closed or filled is complete, so the rule lives in the database, not the UI.

create table public.jobs (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id) on delete restrict,
  title              text not null check (char_length(btrim(title)) between 5 and 120),
  description        text check (char_length(description) <= 8000),
  deliverables       text check (char_length(deliverables) <= 4000),
  acceptance_criteria text check (char_length(acceptance_criteria) <= 4000),
  industry_id        smallint,
  role_id            smallint,
  experience_level   public.experience_level,
  job_type           public.job_type,
  pay_type           public.pay_type,
  pay_structure      public.pay_structure,
  pay_min_paise      bigint check (pay_min_paise is null or pay_min_paise > 0),
  pay_max_paise      bigint,
  currency           char(3) not null default 'INR' check (currency = 'INR'),
  city               text check (char_length(city) <= 80),
  is_remote          boolean not null default false,
  deadline_at        timestamptz,
  start_date         date,
  duration_text      text check (char_length(duration_text) <= 120),
  working_hours_text text check (char_length(working_hours_text) <= 200),
  tools              text[] not null default '{}' check (cardinality(tools) <= 30),
  revision_policy    text check (char_length(revision_policy) <= 500),
  openings           smallint not null default 1 check (openings >= 1),
  hires_count        smallint not null default 0 check (hires_count >= 0),
  state              public.job_state not null default 'draft',
  published_at       timestamptz,
  closed_at          timestamptz,
  filled_at          timestamptz,
  archived_at        timestamptz,
  client_request_id  uuid,
  search             tsvector generated always as (
                       to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, ''))) stored,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (role_id, industry_id) references public.job_roles (id, industry_id),
  unique (id, company_id), -- composite FK target (projects)
  constraint jobs_hires_le_openings check (hires_count <= openings),
  constraint jobs_pay_structure_shape check (
    pay_structure is null
    or (pay_structure = 'fixed' and pay_max_paise is null)
    or (pay_structure = 'range' and pay_max_paise is not null and pay_max_paise >= pay_min_paise)),
  constraint jobs_complete_when_not_draft check (
    state = 'draft' or (
      description is not null and char_length(description) >= 50
      and deliverables is not null and char_length(btrim(deliverables)) >= 10
      and industry_id is not null and role_id is not null
      and experience_level is not null and job_type is not null
      and pay_type is not null and pay_structure is not null and pay_min_paise is not null
      and deadline_at is not null
      and (is_remote or city is not null)))
);
create unique index jobs_client_request_unique on public.jobs (company_id, client_request_id)
  where client_request_id is not null;
create index jobs_open_feed_idx on public.jobs (published_at desc, id) where state = 'open';
create index jobs_company_idx on public.jobs (company_id, state, created_at desc);
create index jobs_open_taxonomy_idx on public.jobs (industry_id, role_id) where state = 'open';
create index jobs_open_pay_idx on public.jobs (pay_type, pay_min_paise) where state = 'open';
create index jobs_open_deadline_idx on public.jobs (deadline_at) where state = 'open';
create index jobs_open_city_idx on public.jobs (lower(city)) where state = 'open';
create index jobs_search_idx on public.jobs using gin (search);
alter table public.jobs enable row level security;
create trigger jobs_set_updated_at before update on public.jobs
  for each row execute function public.set_updated_at();

create table public.job_skills (
  job_id      uuid not null references public.jobs (id) on delete cascade,
  skill_id    uuid not null references public.skills (id) on delete restrict,
  requirement public.requirement_level not null default 'required',
  primary key (job_id, skill_id)
);
create index job_skills_skill_idx on public.job_skills (skill_id, job_id);
alter table public.job_skills enable row level security;

-- ---------------------------------------------------------------------------
-- Applications
-- ---------------------------------------------------------------------------
create table public.applications (
  id             uuid primary key default gen_random_uuid(),
  job_id         uuid not null references public.jobs (id) on delete restrict,
  freelancer_id  uuid not null references public.freelancer_profiles (freelancer_id) on delete restrict,
  status         public.application_status not null default 'applied',
  note           text check (char_length(note) <= 1000),
  cv_version_id  uuid not null references public.cv_versions (id) on delete restrict,
  viewed_at      timestamptz,
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint applications_one_per_job unique (job_id, freelancer_id),
  unique (id, job_id, freelancer_id) -- composite FK target (projects)
);
create index applications_pipeline_idx on public.applications (job_id, status, created_at desc);
create index applications_freelancer_idx on public.applications (freelancer_id, created_at desc);
alter table public.applications enable row level security;
create trigger applications_set_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

-- Immutable copy of what the employer is allowed to see (built server-side only).
create table public.application_snapshots (
  application_id uuid primary key references public.applications (id) on delete restrict,
  schema_version smallint not null default 1,
  snapshot       jsonb not null check (
                   jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) < 200000),
  created_at     timestamptz not null default now()
);
alter table public.application_snapshots enable row level security;
create trigger application_snapshots_append_only before update or delete on public.application_snapshots
  for each row execute function public.reject_modification();

create table public.application_status_history (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete restrict,
  from_status    public.application_status,
  to_status      public.application_status not null,
  actor_id       uuid,
  reason         text check (char_length(reason) <= 500),
  created_at     timestamptz not null default now()
);
create index application_status_history_idx on public.application_status_history (application_id, created_at);
alter table public.application_status_history enable row level security;
create trigger application_status_history_append_only before update or delete on public.application_status_history
  for each row execute function public.reject_modification();

-- Allowed transitions are enforced here for EVERY role (including server code).
create function public.applications_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.job_id is distinct from old.job_id
     or new.freelancer_id is distinct from old.freelancer_id
     or new.cv_version_id is distinct from old.cv_version_id
     or new.note is distinct from old.note
     or new.created_at is distinct from old.created_at then
    raise exception 'application content is immutable' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if not ((old.status = 'applied'    and new.status in ('viewed', 'rejected', 'hired'))
         or (old.status = 'viewed'     and new.status in ('shortlisted', 'rejected', 'hired'))
         or (old.status = 'shortlisted' and new.status in ('rejected', 'hired'))) then
      raise exception 'invalid application transition % -> %', old.status, new.status using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger applications_guard before update on public.applications
  for each row execute function public.applications_guard();

-- Every status change (and creation) is logged automatically.
create function public.applications_log_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.application_status_history (application_id, from_status, to_status, actor_id)
    values (new.id, null, new.status, auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.application_status_history (application_id, from_status, to_status, actor_id, reason)
    values (new.id, old.status, new.status, auth.uid(),
            nullif(left(current_setting('app.status_reason', true), 500), ''));
  end if;
  return null;
end $$;
create trigger applications_log_status after insert or update of status on public.applications
  for each row execute function public.applications_log_status();

-- Private employer notes: never visible to freelancers.
create table public.employer_private_notes (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  company_id     uuid not null references public.companies (id) on delete cascade,
  author_id      uuid not null references public.profiles (id) on delete restrict,
  body           text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index employer_private_notes_idx on public.employer_private_notes (application_id, created_at);
alter table public.employer_private_notes enable row level security;
create trigger employer_private_notes_set_updated_at before update on public.employer_private_notes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Job guards: publish gate, protected columns, scope lock after applications.
-- ---------------------------------------------------------------------------
create function public.jobs_guard() returns trigger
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

  -- Terms an applicant saw must not be silently rewritten (scope revisions are P1).
  if tg_op = 'UPDATE' and (
       new.title is distinct from old.title or new.description is distinct from old.description
       or new.deliverables is distinct from old.deliverables
       or new.pay_type is distinct from old.pay_type or new.pay_structure is distinct from old.pay_structure
       or new.pay_min_paise is distinct from old.pay_min_paise or new.pay_max_paise is distinct from old.pay_max_paise)
     and public.job_has_applications(old.id) then
    raise exception 'job terms are locked once applications exist' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger jobs_guard before insert or update on public.jobs
  for each row execute function public.jobs_guard();

-- Only active skills may be attached to a job that is no longer a draft.
create function public.job_skills_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.skills s where s.id = new.skill_id and s.status = 'active') then
    raise exception 'only active skills can be attached to a job' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger job_skills_guard before insert or update on public.job_skills
  for each row execute function public.job_skills_guard();

-- ---------------------------------------------------------------------------
-- projects: created only inside hire_applicant(); tied to the exact job,
-- application and both parties by composite foreign keys.
-- ---------------------------------------------------------------------------
create table public.projects (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null unique,
  job_id         uuid not null,
  company_id     uuid not null,
  freelancer_id  uuid not null,
  title          text not null check (char_length(btrim(title)) between 1 and 160),
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  state          public.project_state not null default 'setup',
  start_date     date,
  due_date       date,
  completed_at   timestamptz,
  cancelled_at   timestamptz,
  cancel_reason  text check (char_length(cancel_reason) <= 500),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, company_id, freelancer_id),
  foreign key (application_id, job_id, freelancer_id)
    references public.applications (id, job_id, freelancer_id) on delete restrict,
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete restrict,
  check (state <> 'completed' or completed_at is not null),
  check (state <> 'cancelled' or cancelled_at is not null),
  check (due_date is null or start_date is null or due_date >= start_date)
);
create index projects_company_idx on public.projects (company_id, created_at desc);
create index projects_freelancer_idx on public.projects (freelancer_id, created_at desc);
alter table public.projects enable row level security;
create trigger projects_set_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

create function public.projects_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.applications a where a.id = new.application_id and a.status = 'hired') then
      raise exception 'a project can only be created for a hired application' using errcode = '23514';
    end if;
  else
    if new.application_id is distinct from old.application_id or new.job_id is distinct from old.job_id
       or new.company_id is distinct from old.company_id or new.freelancer_id is distinct from old.freelancer_id
       or new.scope_snapshot is distinct from old.scope_snapshot or new.created_at is distinct from old.created_at then
      raise exception 'project identity and scope snapshot are immutable' using errcode = '42501';
    end if;
    if old.state in ('completed', 'cancelled') and new.state is distinct from old.state then
      raise exception 'closed projects cannot change state' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger projects_guard before insert or update on public.projects
  for each row execute function public.projects_guard();
