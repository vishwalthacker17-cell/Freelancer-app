-- Migration 02: settings, profiles (trusted role), freelancer/company identity,
-- consent records and verification METADATA.
-- Source: docs/DATA_MODEL.md sections 3.1, 5, 12.
-- There is NO column anywhere that can hold a PAN (raw, partial or hashed).

-- ---------------------------------------------------------------------------
-- app_settings: non-secret global configuration. Writes: service role / ops only.
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;

-- Production-safe defaults. `min_freelancer_age` is intentionally NOT set
-- (open decision D-01): freelancer onboarding is blocked until it is configured.
insert into public.app_settings (key, value) values
  ('environment', '"production"'),
  ('allow_demo_verification', 'false'),
  ('require_pan_verified_to_apply', 'true');

create function public.app_setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.app_settings where key = p_key
$$;
grant execute on function public.app_setting(text) to authenticated;

-- Demo verification can never be enabled while environment = production.
create function public.app_settings_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_env   jsonb;
  v_allow jsonb;
begin
  if new.key = 'allow_demo_verification' and new.value = 'true'::jsonb then
    select value into v_env from public.app_settings where key = 'environment';
    if v_env = '"production"'::jsonb then
      raise exception 'demo verification cannot be enabled in production' using errcode = '42501';
    end if;
  elsif new.key = 'environment' and new.value = '"production"'::jsonb then
    select value into v_allow from public.app_settings where key = 'allow_demo_verification';
    if v_allow = 'true'::jsonb then
      raise exception 'disable demo verification before switching to production' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger app_settings_guard before insert or update on public.app_settings
  for each row execute function public.app_settings_guard();

-- ---------------------------------------------------------------------------
-- profiles: one per auth user; the trusted role record.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete restrict,
  role          public.account_role not null,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 80),
  account_state public.account_state not null default 'active',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);
alter table public.profiles enable row level security;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Role comes ONLY from the signup account type, and ONLY freelancer/company are
-- accepted. 'admin' (or anything else) makes signup fail. Later edits to
-- user metadata have no effect: this runs once, on insert.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_type text := new.raw_user_meta_data ->> 'account_type';
  v_name text;
begin
  if v_type is null or v_type not in ('freelancer', 'company') then
    raise exception 'invalid_account_type' using errcode = '22023';
  end if;
  v_name := left(btrim(coalesce(
    new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1), '')), 80);
  if v_name = '' then
    v_name := 'New user';
  end if;
  insert into public.profiles (id, role, display_name)
  values (new.id, v_type::public.account_role, v_name);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users can never change id/role/account_state (defence in depth: the column
-- grants in migration 09 already exclude them).
create function public.profiles_protect() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.is_privileged_session()
     and (new.id is distinct from old.id
          or new.role is distinct from old.role
          or new.account_state is distinct from old.account_state
          or new.created_at is distinct from old.created_at) then
    raise exception 'role and account state cannot be changed by users' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.profiles_protect();

-- ---------------------------------------------------------------------------
-- consent_records: which notice a user accepted (append-only; written server-side).
-- ---------------------------------------------------------------------------
create table public.consent_records (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete restrict,
  purpose        public.consent_purpose not null,
  notice_version text not null check (char_length(notice_version) between 1 and 40),
  provider       text,
  accepted_at    timestamptz not null default now()
);
create index consent_records_user_idx on public.consent_records (user_id, accepted_at desc);
alter table public.consent_records enable row level security;
create trigger consent_records_append_only before update or delete on public.consent_records
  for each row execute function public.reject_modification();

-- ---------------------------------------------------------------------------
-- Freelancer identity
-- ---------------------------------------------------------------------------
create table public.freelancer_profiles (
  freelancer_id      uuid primary key references public.profiles (id) on delete cascade,
  headline           text check (char_length(headline) <= 120),
  summary            text check (char_length(summary) <= 2000),
  city               text not null check (char_length(btrim(city)) between 1 and 80),
  employment_status  public.employment_status not null,
  experience_summary text check (char_length(experience_summary) <= 2000),
  availability_note  text check (char_length(availability_note) <= 300),
  profile_visibility public.content_visibility not null default 'application_only',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
alter table public.freelancer_profiles enable row level security;
create trigger freelancer_profiles_set_updated_at before update on public.freelancer_profiles
  for each row execute function public.set_updated_at();

create function public.freelancer_profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = new.freelancer_id and p.role = 'freelancer') then
    raise exception 'profile is not a freelancer account' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger freelancer_profiles_guard before insert on public.freelancer_profiles
  for each row execute function public.freelancer_profiles_guard();

create table public.freelancer_private (
  freelancer_id         uuid primary key references public.freelancer_profiles (freelancer_id) on delete cascade,
  phone                 text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  age_years             smallint not null check (age_years between 1 and 120),
  legal_name            text check (char_length(legal_name) <= 120),
  current_cv_version_id uuid, -- FK added in migration 03 (cv_versions)
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
alter table public.freelancer_private enable row level security;
create trigger freelancer_private_set_updated_at before update on public.freelancer_private
  for each row execute function public.set_updated_at();

-- Minimum age is configurable (open decision D-01). Onboarding is BLOCKED until
-- an operator sets app_settings.min_freelancer_age; nothing is silently assumed.
create function public.freelancer_private_age_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_min jsonb := public.app_setting('min_freelancer_age');
begin
  if v_min is null then
    raise exception 'min_freelancer_age is not configured' using errcode = '55000';
  end if;
  if new.age_years < (v_min #>> '{}')::int then
    raise exception 'below the minimum eligible age' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger freelancer_private_age_guard before insert or update of age_years on public.freelancer_private
  for each row execute function public.freelancer_private_age_guard();

-- PAN verification METADATA only. Writers: service role / Edge Function.
create table public.freelancer_verifications (
  freelancer_id      uuid primary key references public.freelancer_profiles (freelancer_id) on delete cascade,
  kind               public.verification_kind not null default 'pan' check (kind = 'pan'),
  state              public.verification_state not null default 'not_started',
  provider           text check (char_length(provider) <= 60),
  provider_reference text check (char_length(provider_reference) <= 120),
  is_demo            boolean not null default false,
  consent_id         uuid references public.consent_records (id),
  result_meta        jsonb check (
                       result_meta is null or (
                         jsonb_typeof(result_meta) = 'object'
                         and (result_meta - array['pan_active', 'name_match', 'dob_match']) = '{}'::jsonb
                         and octet_length(result_meta::text) < 2000)),
  failure_code       text check (char_length(failure_code) <= 60),
  format_checked_at  timestamptz,
  submitted_at       timestamptz,
  verified_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- A real "verified" needs a provider + reference and can never be demo data.
  constraint pan_verified_needs_provider check (
    state <> 'verified' or (provider is not null and provider_reference is not null and is_demo = false)),
  constraint pan_demo_state_matches check (state <> 'demo_verified' or is_demo = true),
  constraint pan_demo_never_verified check (not is_demo or state <> 'verified')
);
alter table public.freelancer_verifications enable row level security;
create trigger freelancer_verifications_set_updated_at before update on public.freelancer_verifications
  for each row execute function public.set_updated_at();

create function public.init_freelancer_verification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.freelancer_verifications (freelancer_id) values (new.freelancer_id)
  on conflict do nothing;
  return new;
end $$;
create trigger freelancer_profiles_init_verification after insert on public.freelancer_profiles
  for each row execute function public.init_freelancer_verification();

-- ---------------------------------------------------------------------------
-- Company identity
-- ---------------------------------------------------------------------------
create table public.companies (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null unique references public.profiles (id) on delete restrict,
  name          text not null check (char_length(btrim(name)) between 2 and 120),
  description   text not null check (char_length(btrim(description)) between 1 and 2000),
  industry_id   smallint, -- FK added in migration 03 (industries)
  website       text check (website ~ '^https://' and char_length(website) <= 300),
  logo_path     text check (char_length(logo_path) <= 300),
  size_band     public.company_size,
  business_city text not null check (char_length(btrim(business_city)) between 1 and 80),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.companies enable row level security;
create trigger companies_set_updated_at before update on public.companies
  for each row execute function public.set_updated_at();

create function public.companies_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.profiles p where p.id = new.owner_id and p.role = 'company') then
      raise exception 'owner is not a company account' using errcode = '42501';
    end if;
  elsif new.owner_id is distinct from old.owner_id then
    raise exception 'company ownership cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger companies_guard before insert or update on public.companies
  for each row execute function public.companies_guard();

create table public.company_private (
  company_id    uuid primary key references public.companies (id) on delete cascade,
  gstin         text not null unique
                check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'), -- FORMAT check only
  phone         text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  contact_email text not null check (char_length(contact_email) between 3 and 200 and contact_email like '%@%'),
  address_line  text not null check (char_length(btrim(address_line)) between 3 and 300),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.company_private enable row level security;
create trigger company_private_set_updated_at before update on public.company_private
  for each row execute function public.set_updated_at();

-- GST verification METADATA only; no provider credentials, ever.
create table public.company_verifications (
  company_id         uuid primary key references public.companies (id) on delete cascade,
  kind               public.verification_kind not null default 'gst' check (kind = 'gst'),
  state              public.verification_state not null default 'not_started',
  provider           text check (char_length(provider) <= 60),
  provider_reference text check (char_length(provider_reference) <= 120),
  is_demo            boolean not null default false,
  consent_id         uuid references public.consent_records (id),
  result_meta        jsonb check (
                       result_meta is null or (
                         jsonb_typeof(result_meta) = 'object'
                         and (result_meta - array['legal_name_match', 'status_active']) = '{}'::jsonb
                         and octet_length(result_meta::text) < 2000)),
  failure_code       text check (char_length(failure_code) <= 60),
  format_checked_at  timestamptz,
  submitted_at       timestamptz,
  verified_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint gst_verified_needs_provider check (
    state <> 'verified' or (provider is not null and provider_reference is not null and is_demo = false)),
  constraint gst_demo_state_matches check (state <> 'demo_verified' or is_demo = true),
  constraint gst_demo_never_verified check (not is_demo or state <> 'verified')
);
alter table public.company_verifications enable row level security;
create trigger company_verifications_set_updated_at before update on public.company_verifications
  for each row execute function public.set_updated_at();

create function public.init_company_verification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.company_verifications (company_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger companies_init_verification after insert on public.companies
  for each row execute function public.init_company_verification();
