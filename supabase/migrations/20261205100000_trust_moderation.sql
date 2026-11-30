-- Migration 24: trust and moderation. Reports (job, company, applicant, project party) and the moderator review workflow.
--
-- * One `reports` table replaces the narrower job_reports for new reports (old rows are copied in; job_reports is kept,
--   read-only legacy: nothing writes to it any more).
-- * Reports are PRIVATE: readable by the reporter (own rows, neutral status only through list_my_reports) and by moderators.
--   The reported account never sees a report, who made it, or that it exists. A report grants no access to the reported
--   user's private profile, CV, files, contact data or messages.
-- * Reporting needs a real relationship to the target (a job you can see, a company you can see or dealt with, one of your
--   applicants, the other party of your project): no reports about strangers.
-- * Moderators work through reviewed functions that record every step (append-only history + audit event). A moderator can
--   start a review, add an internal note, dismiss, or record an action with a rationale. No function suspends an account,
--   closes a job or deletes content: those enforcement actions need team approval and a dedicated audited function, and are
--   deliberately NOT part of this migration. Nothing happens automatically from a report or from any heuristic.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create function public.report_category_valid(p_category text) returns boolean
language sql immutable set search_path = '' as $$
  select p_category = any (array['fake_or_misleading_job', 'unrealistic_pay_or_terms', 'unpaid_production_work', 'advance_fee_or_suspicious_payment',
    'off_platform_pressure', 'misrepresented_profile_or_work', 'harassment_abuse_inappropriate', 'spam_or_duplicate', 'other'])
$$;

create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reference        text not null unique default ('RPT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  reporter_id      uuid references public.profiles (id) on delete set null,
  target_type      text not null check (target_type in ('job', 'user')),
  job_id           uuid references public.jobs (id) on delete restrict,
  target_user_id   uuid references public.profiles (id) on delete restrict,
  target_company_id uuid references public.companies (id) on delete restrict,
  context_type     text check (context_type in ('job', 'company', 'application', 'project')),
  context_id       uuid,
  category         text not null check (public.report_category_valid(category)),
  details          text check (char_length(details) <= 1000),
  state            text not null default 'open' check (state in ('open', 'reviewing', 'actioned', 'dismissed')),
  moderator_id     uuid references public.profiles (id) on delete set null,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((target_type = 'job' and job_id is not null and target_user_id is null)
      or (target_type = 'user' and target_user_id is not null and job_id is null)),
  check (reporter_id is null or reporter_id is distinct from target_user_id)
);
create index reports_queue_idx on public.reports (state, created_at desc);
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);
-- one live report per reporter and target: a repeat while the first is still being handled is refused
create unique index reports_one_open_job_idx on public.reports (reporter_id, job_id) where job_id is not null and state in ('open', 'reviewing');
create unique index reports_one_open_user_idx on public.reports (reporter_id, target_user_id) where target_user_id is not null and state in ('open', 'reviewing');
alter table public.reports enable row level security;
create trigger reports_set_updated_at before update on public.reports for each row execute function public.set_updated_at();

-- only a moderator function may change a report; its identity fields never change
create function public.reports_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.id, new.reference, new.reporter_id, new.target_type, new.job_id, new.target_user_id, new.target_company_id, new.category, new.details, new.created_at)
     is distinct from
     (old.id, old.reference, old.reporter_id, old.target_type, old.job_id, old.target_user_id, old.target_company_id, old.category, old.details, old.created_at) then
    raise exception 'a report cannot be edited' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger reports_guard before update on public.reports for each row execute function public.reports_guard();

grant select on public.reports to authenticated;
create policy reports_select on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());

create table public.report_actions (
  id           uuid primary key default gen_random_uuid(),
  report_id    uuid not null references public.reports (id) on delete restrict,
  moderator_id uuid not null references public.profiles (id),
  action       text not null check (action in ('review_started', 'note', 'dismissed', 'actioned')),
  from_state   text,
  to_state     text,
  outcome      text check (outcome in ('no_violation_found', 'escalated_to_team', 'warning_recommended', 'closure_recommended')),
  rationale    text check (char_length(rationale) <= 1000),
  created_at   timestamptz not null default now()
);
create index report_actions_idx on public.report_actions (report_id, created_at);
alter table public.report_actions enable row level security;
create trigger report_actions_append_only before update or delete on public.report_actions for each row execute function public.reject_modification();
grant select on public.report_actions to authenticated;
create policy report_actions_select on public.report_actions for select to authenticated using (public.is_admin());

-- copy the earlier job reports (old reason codes mapped to the new categories)
insert into public.reports (reporter_id, target_type, job_id, category, details, state, created_at, context_type, context_id)
select r.reporter_id, 'job', r.job_id,
       case r.reason when 'misleading' then 'fake_or_misleading_job' when 'inappropriate' then 'harassment_abuse_inappropriate'
                     when 'discriminatory' then 'harassment_abuse_inappropriate' when 'spam_or_duplicate' then 'spam_or_duplicate' else 'other' end,
       r.details, case r.status when 'open' then 'open' when 'dismissed' then 'dismissed' else 'actioned' end, r.created_at, 'job', r.job_id
from public.job_reports r
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2. Submitting reports (clients choose a target they have a relationship with; never a free user id)
-- ---------------------------------------------------------------------------
create function public.create_report(
  p_target_type text, p_job uuid, p_user uuid, p_company uuid, p_context_type text, p_context uuid, p_category text, p_details text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid; v_ref text; v_at timestamptz;
begin
  if v_uid is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.report_category_valid(p_category) or (p_target_type = 'job' and p_category = 'misrepresented_profile_or_work') then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  if p_user = v_uid then raise exception 'cannot_report_self' using errcode = '22023'; end if;
  if (select count(*) from public.reports r where r.reporter_id = v_uid and r.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'report_limit' using errcode = '54000';
  end if;
  begin
    insert into public.reports (reporter_id, target_type, job_id, target_user_id, target_company_id, context_type, context_id, category, details)
    values (v_uid, p_target_type, p_job, p_user, p_company, p_context_type, p_context, p_category, nullif(left(btrim(coalesce(p_details, '')), 1000), ''))
    returning id, reference, created_at into v_id, v_ref, v_at;
  exception when unique_violation then
    raise exception 'already_reported' using errcode = '23505';
  end;
  insert into public.audit_events (actor_id, action, entity_type, entity_id) values (v_uid, 'report_submitted', 'report', v_id); -- no text, no names
  return jsonb_build_object('id', v_id, 'reference', v_ref, 'created_at', v_at);
end $$;
revoke execute on function public.create_report(text, uuid, uuid, uuid, text, uuid, text, text) from public, anon, authenticated;

-- A freelancer reports a job they can see (open, or one they applied to).
drop function public.report_job(uuid, text, text);
create function public.report_job(p_job_id uuid, p_category text, p_details text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_report' using errcode = '42501';
  end if;
  if not public.report_category_valid(p_category) or p_category = 'misrepresented_profile_or_work' then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  if not exists (select 1 from public.jobs j where j.id = p_job_id
                 and ((j.state = 'open' and j.deadline_at > now())
                      or exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = v_uid))) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return public.create_report('job', p_job_id, null, null, 'job', p_job_id, p_category, p_details);
end $$;

-- A freelancer reports a company: it has a job they can see, or they applied to it, or they share a project.
create function public.report_company(p_company_id uuid, p_category text, p_details text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_owner uuid;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_report' using errcode = '42501';
  end if;
  select c.owner_id into v_owner from public.companies c where c.id = p_company_id
   and (exists (select 1 from public.jobs j where j.company_id = c.id and j.state = 'open' and j.deadline_at > now())
        or exists (select 1 from public.applications a join public.jobs j on j.id = a.job_id where j.company_id = c.id and a.freelancer_id = v_uid)
        or exists (select 1 from public.projects p where p.company_id = c.id and p.freelancer_id = v_uid));
  if v_owner is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return public.create_report('user', null, v_owner, p_company_id, 'company', p_company_id, p_category, p_details);
end $$;

-- A company reports one of ITS OWN applicants (the target comes from the application, never from a client-sent user id).
create function public.report_applicant(p_application_id uuid, p_category text, p_details text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_freelancer uuid;
begin
  if v_uid is null or public.auth_role() is distinct from 'company' then
    raise exception 'only_companies_can_report_applicants' using errcode = '42501';
  end if;
  select a.freelancer_id into v_freelancer from public.applications a where a.id = p_application_id and public.owns_job(a.job_id);
  if v_freelancer is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return public.create_report('user', null, v_freelancer, null, 'application', p_application_id, p_category, p_details);
end $$;

-- Either party of a project reports the other party.
create function public.report_project_party(p_project_id uuid, p_category text, p_details text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_target uuid; v_company uuid;
begin
  if v_uid is null or not public.is_project_participant(p_project_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  select case when p.freelancer_id = v_uid then c.owner_id else p.freelancer_id end,
         case when p.freelancer_id = v_uid then c.id end
    into v_target, v_company
    from public.projects p join public.companies c on c.id = p.company_id where p.id = p_project_id;
  return public.create_report('user', null, v_target, v_company, 'project', p_project_id, p_category, p_details);
end $$;

-- The reporter's own reports: a reference, what was reported and a NEUTRAL status. No outcome, rationale or moderator.
create function public.list_my_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('reference', r.reference, 'category', r.category, 'created_at', r.created_at,
      'target', case when r.target_type = 'job' then (select 'Job: ' || j.title from public.jobs j where j.id = r.job_id)
                     else coalesce((select 'Company: ' || c.name from public.companies c where c.id = r.target_company_id),
                                   (select 'User: ' || p.display_name from public.profiles p where p.id = r.target_user_id)) end,
      'status', case r.state when 'open' then 'received' when 'reviewing' then 'in_review' else 'reviewed' end) order by r.created_at desc)
    from (select * from public.reports where reporter_id = auth.uid() order by created_at desc limit 50) r), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- 3. Moderator workflow (moderators only; everyone else gets not_found, which does not reveal that a queue exists)
-- ---------------------------------------------------------------------------
create function public.require_moderator() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;
revoke execute on function public.require_moderator() from public, anon, authenticated;

create function public.report_target_summary(r public.reports) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when r.target_type = 'job' then
    (select jsonb_build_object('type', 'job', 'label', j.title, 'state', j.state, 'company', c.name,
        'description', left(j.description, 1500), 'deliverables', left(coalesce(j.deliverables, ''), 800))
       from public.jobs j join public.companies c on c.id = j.company_id where j.id = r.job_id)
  else
    (select jsonb_build_object('type', 'user', 'label', coalesce(co.name, p.display_name), 'role', p.role, 'account_state', p.account_state,
        'company', co.name)
       from public.profiles p left join public.companies co on co.id = r.target_company_id where p.id = r.target_user_id)
  end
$$;
revoke execute on function public.report_target_summary(public.reports) from public, anon, authenticated;

create function public.list_reports(p_state text default null, p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_limit int := least(greatest(coalesce(p_limit, 25), 1), 100); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.require_moderator();
  if p_state is not null and p_state not in ('open', 'reviewing', 'actioned', 'dismissed') then raise exception 'invalid_state' using errcode = '22023'; end if;
  return jsonb_build_object(
    'counts', jsonb_build_object(
      'open', (select count(*) from public.reports where state = 'open'), 'reviewing', (select count(*) from public.reports where state = 'reviewing'),
      'actioned', (select count(*) from public.reports where state = 'actioned'), 'dismissed', (select count(*) from public.reports where state = 'dismissed')),
    'has_more', (select count(*) from public.reports where p_state is null or state = p_state) > v_off + v_limit,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'reference', r.reference, 'state', r.state, 'category', r.category, 'created_at', r.created_at,
        'target_type', r.target_type, 'target', public.report_target_summary(r) ->> 'label', 'has_details', r.details is not null)
        order by r.created_at desc, r.id)
      from (select * from public.reports where p_state is null or state = p_state order by created_at desc, id limit v_limit offset v_off) r), '[]'::jsonb));
end $$;

create function public.get_report(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.reports%rowtype;
begin
  perform public.require_moderator();
  select * into r from public.reports where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'report', jsonb_build_object('id', r.id, 'reference', r.reference, 'state', r.state, 'category', r.category, 'details', r.details,
      'created_at', r.created_at, 'reviewed_at', r.reviewed_at, 'context_type', r.context_type, 'target_type', r.target_type),
    'target', public.report_target_summary(r),
    -- reporter identity is for moderators only; it is never returned to the reported side
    'reporter', (select jsonb_build_object('role', p.role, 'display_name', p.display_name) from public.profiles p where p.id = r.reporter_id),
    'other_reports_on_target', (select count(*) from public.reports o where o.id <> r.id and o.target_type = r.target_type
                                and o.job_id is not distinct from r.job_id and o.target_user_id is not distinct from r.target_user_id),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('action', a.action, 'from_state', a.from_state, 'to_state', a.to_state, 'outcome', a.outcome,
        'rationale', a.rationale, 'at', a.created_at, 'moderator', (select p.display_name from public.profiles p where p.id = a.moderator_id)) order by a.created_at, a.id)
      from public.report_actions a where a.report_id = r.id), '[]'::jsonb),
    'can', jsonb_build_object('start_review', r.state = 'open', 'dismiss', r.state in ('open', 'reviewing'), 'action', r.state = 'reviewing', 'note', true));
end $$;

create function public.moderator_start_review(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports%rowtype;
begin
  perform public.require_moderator();
  select * into r from public.reports where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if r.state <> 'open' then raise exception 'invalid_transition' using errcode = '23514'; end if;
  update public.reports set state = 'reviewing', moderator_id = auth.uid() where id = p_id;
  insert into public.report_actions (report_id, moderator_id, action, from_state, to_state, created_at) values (p_id, auth.uid(), 'review_started', 'open', 'reviewing', clock_timestamp());
  insert into public.audit_events (actor_id, action, entity_type, entity_id) values (auth.uid(), 'report_review_started', 'report', p_id);
end $$;

create function public.moderator_add_note(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_note text := btrim(coalesce(p_note, '')); r public.reports%rowtype;
begin
  perform public.require_moderator();
  select * into r from public.reports where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if char_length(v_note) not between 5 and 1000 then raise exception 'note_required' using errcode = '22023'; end if;
  insert into public.report_actions (report_id, moderator_id, action, from_state, to_state, rationale, created_at) values (p_id, auth.uid(), 'note', r.state, r.state, v_note, clock_timestamp());
  insert into public.audit_events (actor_id, action, entity_type, entity_id) values (auth.uid(), 'report_note_added', 'report', p_id);
end $$;

-- Dismiss (open or reviewing) or record an action (reviewing). A written rationale is always required. An "action" here is a
-- RECORDED recommendation for the team (escalate, warn, consider closing): it changes nothing about the job or account.
create function public.moderator_resolve_report(p_id uuid, p_decision text, p_outcome text, p_rationale text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports%rowtype; v_why text := btrim(coalesce(p_rationale, ''));
begin
  perform public.require_moderator();
  select * into r from public.reports where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_decision not in ('dismissed', 'actioned') then raise exception 'invalid_decision' using errcode = '22023'; end if;
  if char_length(v_why) not between 10 and 1000 then raise exception 'rationale_required' using errcode = '22023'; end if;
  if (p_decision = 'dismissed' and r.state not in ('open', 'reviewing')) or (p_decision = 'actioned' and r.state <> 'reviewing') then
    raise exception 'invalid_transition' using errcode = '23514';
  end if;
  if p_decision = 'actioned' and not (coalesce(p_outcome, '') = any (array['escalated_to_team', 'warning_recommended', 'closure_recommended'])) then
    raise exception 'outcome_required' using errcode = '22023';
  end if;
  update public.reports set state = p_decision, moderator_id = coalesce(moderator_id, auth.uid()), reviewed_at = now() where id = p_id;
  insert into public.report_actions (report_id, moderator_id, action, from_state, to_state, outcome, rationale, created_at)
  values (p_id, auth.uid(), p_decision, r.state, p_decision, case when p_decision = 'actioned' then p_outcome else 'no_violation_found' end, v_why, clock_timestamp());
  insert into public.audit_events (actor_id, action, entity_type, entity_id) values (auth.uid(), 'report_' || p_decision, 'report', p_id);
end $$;

grant execute on function public.report_job(uuid, text, text), public.report_company(uuid, text, text), public.report_applicant(uuid, text, text),
  public.report_project_party(uuid, text, text), public.list_my_reports(), public.list_reports(text, int, int), public.get_report(uuid),
  public.moderator_start_review(uuid), public.moderator_add_note(uuid, text), public.moderator_resolve_report(uuid, text, text, text) to authenticated;
