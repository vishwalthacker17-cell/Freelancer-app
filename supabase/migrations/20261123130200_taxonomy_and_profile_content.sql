-- Migration 03: taxonomy, skills, interests, experience, CV versions, portfolio.
-- Source: docs/DATA_MODEL.md sections 3.2, 3.3, 6, 8.
-- No PostGIS dependency (open question Q-09): the job work-location column is
-- deferred to a later migration once the extension is confirmed/approved.

create table public.industries (
  id         smallint generated always as identity primary key,
  slug       text not null unique check (slug ~ '^[a-z0-9_]+$'),
  name       text not null check (char_length(name) between 1 and 80),
  sort_order smallint not null default 0,
  active     boolean not null default true
);
alter table public.industries enable row level security;

create table public.job_roles (
  id          smallint generated always as identity primary key,
  industry_id smallint not null references public.industries (id),
  slug        text not null check (slug ~ '^[a-z0-9_]+$'),
  name        text not null check (char_length(name) between 1 and 80),
  active      boolean not null default true,
  unique (industry_id, slug),
  unique (id, industry_id) -- target for composite FKs: a role can only be used with its own industry
);
alter table public.job_roles enable row level security;

alter table public.companies
  add constraint companies_industry_fk foreign key (industry_id) references public.industries (id);

create table public.skills (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  industry_id smallint references public.industries (id),
  status      public.skill_status not null default 'pending',
  suggested_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index skills_name_unique on public.skills (lower(btrim(name)));
create index skills_status_idx on public.skills (status);
alter table public.skills enable row level security;

create table public.freelancer_skills (
  freelancer_id uuid not null references public.freelancer_profiles (freelancer_id) on delete cascade,
  skill_id      uuid not null references public.skills (id) on delete restrict,
  level         public.skill_level,
  years         numeric(3, 1) check (years between 0 and 60),
  created_at    timestamptz not null default now(),
  primary key (freelancer_id, skill_id)
);
create index freelancer_skills_skill_idx on public.freelancer_skills (skill_id);
alter table public.freelancer_skills enable row level security;

create table public.freelancer_interests (
  id            uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references public.freelancer_profiles (freelancer_id) on delete cascade,
  industry_id   smallint not null references public.industries (id),
  role_id       smallint,
  foreign key (role_id, industry_id) references public.job_roles (id, industry_id)
);
create unique index freelancer_interests_unique
  on public.freelancer_interests (freelancer_id, industry_id, coalesce(role_id, 0));
alter table public.freelancer_interests enable row level security;

create table public.experience_entries (
  id                 uuid primary key default gen_random_uuid(),
  freelancer_id      uuid not null references public.freelancer_profiles (freelancer_id) on delete cascade,
  title              text not null check (char_length(btrim(title)) between 1 and 120),
  organisation_label text check (char_length(organisation_label) <= 120),
  start_date         date not null,
  end_date           date,
  is_current         boolean not null default false,
  description        text check (char_length(description) <= 2000),
  responsibilities   text check (char_length(responsibilities) <= 2000),
  outcomes           text check (char_length(outcomes) <= 2000),
  visibility         public.content_visibility not null default 'application_only',
  sort_order         smallint not null default 0,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (not is_current or end_date is null)
);
create index experience_entries_owner_idx on public.experience_entries (freelancer_id, sort_order);
alter table public.experience_entries enable row level security;
create trigger experience_entries_set_updated_at before update on public.experience_entries
  for each row execute function public.set_updated_at();

-- Immutable CV versions; an application points at the exact version it sent.
create table public.cv_versions (
  id            uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references public.freelancer_profiles (freelancer_id) on delete cascade,
  storage_path  text not null unique,
  mime_type     text not null check (mime_type in (
                  'application/pdf', 'application/msword',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  size_bytes    integer not null check (size_bytes between 1 and 5242880),
  original_name text check (char_length(original_name) <= 200), -- display only, never used as a path
  hidden_at     timestamptz,
  created_at    timestamptz not null default now(),
  check (storage_path like freelancer_id::text || '/%')
);
create index cv_versions_owner_idx on public.cv_versions (freelancer_id, created_at desc);
alter table public.cv_versions enable row level security;

alter table public.freelancer_private
  add constraint freelancer_private_cv_fk foreign key (current_cv_version_id) references public.cv_versions (id);

create function public.freelancer_private_cv_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.current_cv_version_id is not null and not exists (
    select 1 from public.cv_versions cv
    where cv.id = new.current_cv_version_id and cv.freelancer_id = new.freelancer_id) then
    raise exception 'cv version does not belong to this freelancer' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger freelancer_private_cv_guard before insert or update of current_cv_version_id on public.freelancer_private
  for each row execute function public.freelancer_private_cv_guard();

-- cv_versions: only hidden_at may change after insert.
create function public.cv_versions_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'cv versions cannot be deleted' using errcode = '42501';
  end if;
  if (new.id, new.freelancer_id, new.storage_path, new.mime_type, new.size_bytes, new.original_name, new.created_at)
     is distinct from
     (old.id, old.freelancer_id, old.storage_path, old.mime_type, old.size_bytes, old.original_name, old.created_at) then
    raise exception 'cv versions are immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger cv_versions_immutable before update or delete on public.cv_versions
  for each row execute function public.cv_versions_immutable();

-- Portfolio: freelancer-supplied evidence. There is intentionally NO
-- "verified" column: nothing here is independently verified.
create table public.portfolio_items (
  id                uuid primary key default gen_random_uuid(),
  freelancer_id     uuid not null references public.freelancer_profiles (freelancer_id) on delete cascade,
  title             text not null check (char_length(btrim(title)) between 1 and 120),
  summary           text not null check (char_length(btrim(summary)) between 1 and 2000),
  problem_brief     text check (char_length(problem_brief) <= 2000),
  contribution_role text not null check (char_length(btrim(contribution_role)) between 1 and 200),
  deliverables_text text check (char_length(deliverables_text) <= 2000),
  tools             text[] not null default '{}' check (cardinality(tools) <= 30),
  period_start      date,
  period_end        date,
  outcome           text check (char_length(outcome) <= 1000),
  public_url        text check (public_url ~ '^https://' and char_length(public_url) <= 300),
  visibility        public.content_visibility not null default 'private',
  archived_at       timestamptz,
  sort_order        smallint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (period_end is null or period_start is null or period_end >= period_start)
);
create index portfolio_items_owner_idx on public.portfolio_items (freelancer_id, archived_at, sort_order);
alter table public.portfolio_items enable row level security;
create trigger portfolio_items_set_updated_at before update on public.portfolio_items
  for each row execute function public.set_updated_at();

create table public.portfolio_item_skills (
  item_id  uuid not null references public.portfolio_items (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete restrict,
  primary key (item_id, skill_id)
);
alter table public.portfolio_item_skills enable row level security;

create table public.portfolio_media (
  id             uuid primary key default gen_random_uuid(),
  item_id        uuid not null references public.portfolio_items (id) on delete cascade,
  freelancer_id  uuid not null references public.freelancer_profiles (freelancer_id) on delete cascade,
  storage_bucket text not null default 'portfolio-private' check (storage_bucket = 'portfolio-private'),
  storage_path   text not null unique,
  mime_type      text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')),
  size_bytes     integer not null check (size_bytes between 1 and 10485760),
  kind           text not null check (kind in ('image', 'document')),
  created_at     timestamptz not null default now(),
  check (storage_path like freelancer_id::text || '/%')
);
create index portfolio_media_item_idx on public.portfolio_media (item_id);
alter table public.portfolio_media enable row level security;
