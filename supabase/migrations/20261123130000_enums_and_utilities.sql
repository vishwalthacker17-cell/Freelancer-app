-- Migration 01: enums, utility functions and default-privilege lockdown.
-- Source: docs/DATA_MODEL.md section 2, docs/RLS_MATRIX.md section 1.
-- Additive only: creates new types and functions, changes nothing that exists.
-- NOT applied to any hosted project; review before `supabase db push`.

-- ---------------------------------------------------------------------------
-- Deny by default: objects created in `public` from now on are NOT granted to
-- anon/authenticated. Every table gets explicit, minimal grants (migration 09).
-- service_role keeps its default privileges (Edge Functions need them).
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
-- PostgreSQL grants EXECUTE to PUBLIC on every new function by default. That
-- implicit grant lives in the GLOBAL default ACL, so it must be revoked here
-- (not only in-schema), otherwise `anon` could call every function we create.
alter default privileges revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Enums (closed value sets; add-only via later migrations).
-- ---------------------------------------------------------------------------
create type public.account_role as enum ('freelancer', 'company', 'admin');
create type public.account_state as enum ('active', 'suspended', 'closed');
create type public.content_visibility as enum ('private', 'application_only', 'logged_in', 'public');
create type public.employment_status as enum ('employed', 'unemployed', 'student', 'freelancing');
create type public.skill_status as enum ('active', 'pending', 'rejected');
create type public.skill_level as enum ('beginner', 'intermediate', 'advanced');
create type public.requirement_level as enum ('required', 'preferred');
create type public.experience_level as enum ('fresher', 'years_1_3', 'years_3_plus');
create type public.job_type as enum ('full_time', 'part_time', 'one_time_project');
create type public.pay_type as enum ('per_project', 'per_hour', 'per_month');
create type public.pay_structure as enum ('fixed', 'range');
-- `expired` is derived (open and deadline_at <= now()), never stored.
create type public.job_state as enum ('draft', 'open', 'closed', 'filled');
create type public.application_status as enum ('applied', 'viewed', 'shortlisted', 'rejected', 'hired');
create type public.verification_kind as enum ('pan', 'gst');
-- format_checked and demo_verified are never "verified"; unavailable = provider not configured/down.
create type public.verification_state as enum (
  'not_started', 'format_checked', 'pending', 'verified', 'failed', 'needs_support', 'unavailable', 'demo_verified'
);
create type public.consent_purpose as enum ('pan_verification', 'gst_verification', 'privacy_notice');
create type public.company_size as enum ('solo', 's_2_10', 's_11_50', 's_51_200', 's_200_plus');
create type public.project_state as enum ('setup', 'active', 'in_review', 'revision_requested', 'completed', 'cancelled');
create type public.task_status as enum ('todo', 'in_progress', 'in_review', 'done');
create type public.task_priority as enum ('low', 'normal', 'high');
create type public.milestone_status as enum ('not_started', 'in_progress', 'submitted', 'approved', 'revision_requested');
create type public.deliverable_state as enum ('awaiting_submission', 'submitted', 'changes_requested', 'approved');
create type public.review_decision as enum ('approved', 'changes_requested');
create type public.deliverable_kind as enum ('file', 'link');
create type public.activity_action as enum (
  'project_created', 'project_state_changed', 'task_created', 'task_status_changed', 'milestone_changed',
  'file_uploaded', 'deliverable_submitted', 'revision_requested', 'deliverable_approved'
);
create type public.notification_type as enum (
  'new_matching_job', 'application_status_changed', 'new_application', 'job_deadline_approaching',
  'task_assigned', 'task_due_changed', 'task_overdue', 'project_message', 'deliverable_submitted',
  'revision_requested', 'deliverable_approved', 'milestone_status_changed', 'project_completed', 'project_cancelled'
);

-- ---------------------------------------------------------------------------
-- Utility functions
-- ---------------------------------------------------------------------------
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Append-only guard. Bound to the service role too (triggers fire for every role).
create function public.reject_modification() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'table % is append-only', tg_table_name using errcode = '42501';
end $$;

-- True for server-side sessions (postgres, service_role, definer functions).
-- Client sessions run as `anon` or `authenticated`.
create function public.is_privileged_session() returns boolean
language sql stable set search_path = '' as $$
  select current_user not in ('anon', 'authenticated')
$$;

-- Safe text -> uuid cast for storage-path parsing (returns null instead of raising).
create function public.try_uuid(p_text text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end $$;

grant execute on function public.is_privileged_session() to authenticated;
grant execute on function public.try_uuid(text) to authenticated;
