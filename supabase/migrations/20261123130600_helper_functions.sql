-- Migration 07: authorisation helper functions used by policies, triggers,
-- RPCs and Storage policies. Source: docs/RLS_MATRIX.md section 2.
--
-- All are SECURITY DEFINER + STABLE with a pinned empty search_path so they can
-- read ownership tables without recursing into RLS. They derive identity ONLY
-- from auth.uid(). EXECUTE is revoked from PUBLIC/anon by default (migration 01)
-- and granted explicitly below. Review each as its own attack surface.

create function public.auth_role() returns public.account_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.account_state = 'active'
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.auth_role() = 'admin', false)
$$;

create function public.owns_company(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.companies c
    where c.id = p_company and c.owner_id = auth.uid() and public.auth_role() = 'company')
$$;

create function public.owns_job(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
    where j.id = p_job and public.owns_company(j.company_id))
$$;

create function public.job_has_applications(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a where a.job_id = p_job)
$$;

create function public.job_is_draft_owned(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
    where j.id = p_job and j.state = 'draft' and public.owns_company(j.company_id))
$$;

-- True when `p_application` was submitted to a job of the caller's company.
create function public.owns_application_job(p_application uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.applications a
    where a.id = p_application and public.owns_job(a.job_id))
$$;

create function public.application_company_id(p_application uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select j.company_id from public.applications a join public.jobs j on j.id = a.job_id
  where a.id = p_application
$$;

create function public.can_read_application(p_application uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.applications a
    where a.id = p_application
      and (a.freelancer_id = auth.uid() or public.owns_job(a.job_id)))
$$;

-- A company may read a freelancer's live profile only if the freelancer chose
-- logged-in/public visibility (default is application_only: snapshot only).
create function public.freelancer_visible_to_company(p_freelancer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.auth_role() = 'company' and exists (
    select 1 from public.freelancer_profiles fp
    where fp.freelancer_id = p_freelancer and fp.profile_visibility in ('logged_in', 'public'))
$$;

create function public.is_project_participant(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project
      and ((p.freelancer_id = auth.uid() and public.auth_role() = 'freelancer')
        or (public.owns_company(p.company_id))))
$$;

create function public.is_project_company(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p where p.id = p_project and public.owns_company(p.company_id))
$$;

create function public.is_project_freelancer(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project and p.freelancer_id = auth.uid() and public.auth_role() = 'freelancer')
$$;

-- Is `p_user` one of the project's two parties? (used for task assignees)
create function public.is_project_participant_user(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    left join public.companies c on c.id = p.company_id
    where p.id = p_project and (p.freelancer_id = p_user or c.owner_id = p_user))
$$;

create function public.file_is_referenced(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deliverable_versions v where v.file_id = p_file)
$$;

-- Publication gate (docs/DATA_MODEL.md section 5): a REAL verification, or a
-- demo verification outside production when explicitly enabled.
create function public.company_can_publish(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_verifications v
    where v.company_id = p_company
      and (
        (v.state = 'verified' and v.is_demo = false)
        or (v.state = 'demo_verified' and v.is_demo = true
            and public.app_setting('environment') is distinct from '"production"'::jsonb
            and public.app_setting('allow_demo_verification') = 'true'::jsonb)))
$$;

-- Public badge for a company (exposes only a coarse label, never provider data).
create function public.company_badge(p_company uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when v.state = 'verified' and not v.is_demo then 'verified'
    when v.state = 'demo_verified' then 'demo_only'
    when v.state in ('pending', 'format_checked') then 'pending'
    else 'not_verified' end
  from public.company_verifications v where v.company_id = p_company
$$;

-- Storage-policy helpers ------------------------------------------------------

-- Company may read a CV object only if one of its jobs received an application with that exact CV.
create function public.company_can_read_cv_path(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.cv_versions cv
    join public.applications a on a.cv_version_id = cv.id
    where cv.storage_path = p_path and public.owns_job(a.job_id))
$$;

-- Company may read portfolio media if it appears in the snapshot of an application
-- to one of its jobs, or the item/profile is shared at logged_in/public visibility.
create function public.company_can_read_portfolio_path(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.auth_role() = 'company' and exists (
    select 1 from public.portfolio_media m
    join public.portfolio_items i on i.id = m.item_id
    join public.freelancer_profiles fp on fp.freelancer_id = i.freelancer_id
    where m.storage_path = p_path
      and (
        (i.visibility in ('logged_in', 'public') and fp.profile_visibility in ('logged_in', 'public'))
        or exists (
          select 1
          from public.applications a
          join public.application_snapshots s on s.application_id = a.id
          where a.freelancer_id = i.freelancer_id and public.owns_job(a.job_id)
            and exists (
              select 1
              from jsonb_array_elements(coalesce(s.snapshot -> 'portfolio', '[]'::jsonb)) p,
                   jsonb_array_elements_text(coalesce(p -> 'media_ids', '[]'::jsonb)) mid
              where mid = m.id::text))))
$$;

create function public.registered_cv_path(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.cv_versions cv where cv.storage_path = p_path and cv.freelancer_id = auth.uid())
$$;

create function public.registered_portfolio_path(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.portfolio_media m where m.storage_path = p_path and m.freelancer_id = auth.uid())
$$;

create function public.registered_project_file_path(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_files f
    where f.storage_path = p_path and f.storage_bucket = p_bucket
      and f.uploader_id = auth.uid() and f.deleted_at is null
      and public.is_project_participant(f.project_id)
      and public.project_is_writable(f.project_id))
$$;

create function public.can_read_project_file_path(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_files f
    where f.storage_path = p_path and f.storage_bucket = p_bucket
      and public.is_project_participant(f.project_id))
$$;

-- Grants: policies/triggers evaluate these as the calling client role.
grant execute on function
  public.auth_role(), public.is_admin(), public.owns_company(uuid), public.owns_job(uuid),
  public.job_has_applications(uuid), public.job_is_draft_owned(uuid), public.owns_application_job(uuid),
  public.application_company_id(uuid), public.can_read_application(uuid),
  public.freelancer_visible_to_company(uuid), public.is_project_participant(uuid),
  public.is_project_company(uuid), public.is_project_freelancer(uuid),
  public.is_project_participant_user(uuid, uuid), public.file_is_referenced(uuid),
  public.project_is_writable(uuid), public.company_can_publish(uuid), public.company_badge(uuid),
  public.company_can_read_cv_path(text), public.company_can_read_portfolio_path(text),
  public.registered_cv_path(text), public.registered_portfolio_path(text),
  public.registered_project_file_path(text, text), public.can_read_project_file_path(text, text)
to authenticated;
