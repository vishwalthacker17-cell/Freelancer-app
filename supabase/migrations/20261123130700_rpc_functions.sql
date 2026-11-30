-- Migration 08: transactional RPCs for state-machine and privileged writes.
-- Source: docs/DATA_MODEL.md sections 7, 9, 12; docs/RLS_MATRIX.md section 4.
--
-- All are SECURITY DEFINER with an empty search_path. Identity is taken ONLY
-- from auth.uid(); no function accepts a user id. Each re-checks role,
-- ownership, current state and input, so a forged client call cannot bypass
-- the rules even though the functions run with elevated privileges.
-- Internal helpers (notify, build_application_snapshot) are NOT granted to clients.

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------
create function public.notify(
  p_recipient uuid, p_type public.notification_type, p_title text, p_body text,
  p_route text, p_entity_type text, p_entity uuid, p_dedupe text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (recipient_id, type, title, body, route, entity_type, entity_id, dedupe_key)
  values (p_recipient, p_type, left(p_title, 120), left(coalesce(p_body, ''), 200), p_route, p_entity_type, p_entity, p_dedupe)
  on conflict (recipient_id, dedupe_key) do nothing
$$;

-- Builds the employer-visible snapshot from an allow-list. Excludes age, legal
-- name, PAN or any verification data, and private/archived content.
create function public.build_application_snapshot(p_freelancer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'display_name', p.display_name,
    'headline', fp.headline,
    'summary', fp.summary,
    'city', fp.city,
    'employment_status', fp.employment_status,
    'experience_summary', fp.experience_summary,
    'availability_note', fp.availability_note,
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object('skill_id', s.id, 'name', s.name, 'level', fs.level, 'years', fs.years)
                       order by s.name)
      from public.freelancer_skills fs join public.skills s on s.id = fs.skill_id
      where fs.freelancer_id = p_freelancer), '[]'::jsonb),
    'experience', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', e.title, 'organisation_label', e.organisation_label, 'start_date', e.start_date,
               'end_date', e.end_date, 'is_current', e.is_current, 'description', e.description,
               'responsibilities', e.responsibilities, 'outcomes', e.outcomes)
             order by e.sort_order, e.start_date desc)
      from public.experience_entries e
      where e.freelancer_id = p_freelancer and e.archived_at is null and e.visibility <> 'private'), '[]'::jsonb),
    'portfolio', coalesce((
      select jsonb_agg(jsonb_build_object(
               'item_id', i.id, 'title', i.title, 'summary', i.summary, 'contribution_role', i.contribution_role,
               'problem_brief', i.problem_brief, 'tools', i.tools, 'outcome', i.outcome, 'public_url', i.public_url,
               'period_start', i.period_start, 'period_end', i.period_end,
               'skills', coalesce((select jsonb_agg(s2.name order by s2.name)
                                   from public.portfolio_item_skills pis join public.skills s2 on s2.id = pis.skill_id
                                   where pis.item_id = i.id), '[]'::jsonb),
               'media_ids', coalesce((select jsonb_agg(m.id) from public.portfolio_media m where m.item_id = i.id),
                                     '[]'::jsonb))
             order by i.sort_order)
      from public.portfolio_items i
      where i.freelancer_id = p_freelancer and i.archived_at is null and i.visibility <> 'private'), '[]'::jsonb),
    'contact', jsonb_build_object('phone', pr.phone, 'email', u.email)
  )
  from public.profiles p
  join public.freelancer_profiles fp on fp.freelancer_id = p.id
  join public.freelancer_private pr on pr.freelancer_id = p.id
  join auth.users u on u.id = p.id
  where p.id = p_freelancer
$$;

-- ---------------------------------------------------------------------------
-- Applications
-- ---------------------------------------------------------------------------
create function public.apply_to_job(p_job_id uuid, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_job   public.jobs%rowtype;
  v_cv    uuid;
  v_app   uuid;
  v_owner uuid;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_apply' using errcode = '42501';
  end if;

  select * into v_job from public.jobs where id = p_job_id;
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

  insert into public.applications (job_id, freelancer_id, note, cv_version_id)
  values (p_job_id, v_uid, nullif(btrim(p_note), ''), v_cv)
  on conflict (job_id, freelancer_id) do nothing
  returning id into v_app;
  if v_app is null then
    raise exception 'already_applied' using errcode = '23505';
  end if;

  insert into public.application_snapshots (application_id, snapshot)
  values (v_app, public.build_application_snapshot(v_uid));

  select c.owner_id into v_owner from public.companies c where c.id = v_job.company_id;
  perform public.notify(v_owner, 'new_application', 'New application', 'A freelancer applied to "' || v_job.title || '"',
    '/company/jobs/' || p_job_id || '/applicants/' || v_app, 'application', v_app, 'new_application:' || v_app);
  return v_app;
end $$;

-- First authorised open: applied -> viewed, exactly once (idempotent).
create function public.open_application(p_application_id uuid) returns public.application_status
language plpgsql security definer set search_path = '' as $$
declare
  v_app public.applications%rowtype;
  v_title text;
begin
  select a.* into v_app from public.applications a where a.id = p_application_id for update;
  if not found or not public.owns_job(v_app.job_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_app.status = 'applied' then
    update public.applications set status = 'viewed', viewed_at = now() where id = p_application_id;
    select j.title into v_title from public.jobs j where j.id = v_app.job_id;
    perform public.notify(v_app.freelancer_id, 'application_status_changed', 'Application viewed',
      'The company viewed your application for "' || v_title || '"',
      '/freelancer/offers/' || p_application_id, 'application', p_application_id,
      'app_status:' || p_application_id || ':viewed');
    return 'viewed';
  end if;
  return v_app.status;
end $$;

-- Shortlist / reject. `p_reason` is visible to the applicant (status history);
-- private employer remarks belong in employer_private_notes.
-- Hiring has its own function; `viewed` is set only by open_application.
create function public.update_application_status(
  p_application_id uuid, p_to public.application_status, p_reason text default null
) returns public.application_status
language plpgsql security definer set search_path = '' as $$
declare
  v_app   public.applications%rowtype;
  v_title text;
begin
  if p_to not in ('shortlisted', 'rejected') then
    raise exception 'use_dedicated_function' using errcode = '22023';
  end if;
  select a.* into v_app from public.applications a where a.id = p_application_id for update;
  if not found or not public.owns_job(v_app.job_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform set_config('app.status_reason', coalesce(left(p_reason, 500), ''), true);
  update public.applications
     set status = p_to,
         decided_at = case when p_to = 'rejected' then now() else decided_at end
   where id = p_application_id; -- applications_guard validates the transition
  select j.title into v_title from public.jobs j where j.id = v_app.job_id;
  perform public.notify(v_app.freelancer_id, 'application_status_changed', 'Application ' || p_to,
    'Your application for "' || v_title || '" is now ' || p_to,
    '/freelancer/offers/' || p_application_id, 'application', p_application_id,
    'app_status:' || p_application_id || ':' || p_to);
  return p_to;
end $$;

-- Atomic hire: job capacity + application state + project creation succeed or
-- fail together. Retrying returns the existing project instead of a duplicate.
create function public.hire_applicant(p_application_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_job_id uuid;
  v_job    public.jobs%rowtype;
  v_app    public.applications%rowtype;
  v_pid    uuid;
begin
  select a.job_id into v_job_id from public.applications a where a.id = p_application_id;
  if v_job_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Lock order: job, then application (prevents overfilling under concurrency).
  select * into v_job from public.jobs where id = v_job_id for update;
  if not public.owns_company(v_job.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select a.* into v_app from public.applications a where a.id = p_application_id for update;

  if v_app.status = 'hired' then
    select p.id into v_pid from public.projects p where p.application_id = p_application_id;
    return v_pid;
  end if;
  if v_app.status not in ('applied', 'viewed', 'shortlisted') then
    raise exception 'invalid_state' using errcode = '23514';
  end if;
  if v_job.state <> 'open' then
    raise exception 'job_not_open' using errcode = '23514';
  end if;
  if v_job.hires_count >= v_job.openings then
    raise exception 'no_openings' using errcode = '23514';
  end if;

  perform set_config('app.status_reason', 'Hired', true);
  update public.applications set status = 'hired', decided_at = now() where id = p_application_id;

  update public.jobs
     set hires_count = hires_count + 1,
         state = case when hires_count + 1 >= openings then 'filled'::public.job_state else state end,
         filled_at = case when hires_count + 1 >= openings then now() else filled_at end
   where id = v_job.id;

  insert into public.projects (application_id, job_id, company_id, freelancer_id, title, scope_snapshot)
  values (v_app.id, v_job.id, v_job.company_id, v_app.freelancer_id, v_job.title,
    jsonb_build_object(
      'description', v_job.description, 'deliverables', v_job.deliverables,
      'acceptance_criteria', v_job.acceptance_criteria, 'pay_type', v_job.pay_type,
      'pay_structure', v_job.pay_structure, 'pay_min_paise', v_job.pay_min_paise,
      'pay_max_paise', v_job.pay_max_paise, 'currency', v_job.currency,
      'deadline_at', v_job.deadline_at, 'start_date', v_job.start_date,
      'duration_text', v_job.duration_text, 'job_id', v_job.id, 'company_id', v_job.company_id,
      'freelancer_id', v_app.freelancer_id, 'agreed_at', now()))
  returning id into v_pid;

  perform public.log_activity(v_pid, 'project_created', 'project', v_pid, 'Project created from hired application');
  perform public.notify(v_app.freelancer_id, 'application_status_changed', 'You were hired',
    'You were hired for "' || v_job.title || '"', '/projects/' || v_pid, 'project', v_pid,
    'app_status:' || p_application_id || ':hired');
  return v_pid;
end $$;

-- ---------------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------------
create function public.publish_job(p_job_id uuid) returns void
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

  -- The jobs trigger re-checks the verification gate and the deadline; the
  -- table CHECK rejects an incomplete job.
  update public.jobs set state = 'open', published_at = now() where id = p_job_id;

  insert into public.notifications (recipient_id, type, title, body, route, entity_type, entity_id, dedupe_key)
  select distinct fi.freelancer_id, 'new_matching_job'::public.notification_type, 'New job matches your interests',
         left(v_job.title, 150), '/freelancer/jobs/' || p_job_id, 'job', p_job_id, 'matching_job:' || p_job_id
  from public.freelancer_interests fi
  where fi.industry_id = v_job.industry_id and (fi.role_id is null or fi.role_id = v_job.role_id)
  limit 500
  on conflict (recipient_id, dedupe_key) do nothing;
end $$;

create function public.close_job(p_job_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not public.owns_company(v_job.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_job.state <> 'open' then
    raise exception 'invalid_state' using errcode = '23514';
  end if;
  update public.jobs set state = 'closed', closed_at = now() where id = p_job_id;
end $$;

-- ---------------------------------------------------------------------------
-- Workroom
-- ---------------------------------------------------------------------------
create function public.set_project_state(
  p_project_id uuid, p_to public.project_state, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.projects%rowtype;
begin
  select * into v_p from public.projects where id = p_project_id for update;
  if not found or not public.owns_company(v_p.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not ((v_p.state = 'setup' and p_to in ('active', 'cancelled'))
       or (v_p.state = 'active' and p_to in ('in_review', 'completed', 'cancelled'))
       or (v_p.state = 'in_review' and p_to in ('active', 'revision_requested', 'completed', 'cancelled'))
       or (v_p.state = 'revision_requested' and p_to in ('active', 'in_review', 'cancelled'))) then
    raise exception 'invalid project transition % -> %', v_p.state, p_to using errcode = '23514';
  end if;
  update public.projects
     set state = p_to,
         completed_at = case when p_to = 'completed' then now() else completed_at end,
         cancelled_at = case when p_to = 'cancelled' then now() else cancelled_at end,
         cancel_reason = case when p_to = 'cancelled' then left(p_reason, 500) else cancel_reason end
   where id = p_project_id;
  if p_to in ('completed', 'cancelled') then
    perform public.notify(v_p.freelancer_id,
      case when p_to = 'completed' then 'project_completed'::public.notification_type
           else 'project_cancelled'::public.notification_type end,
      'Project ' || p_to, 'The project "' || v_p.title || '" is now ' || p_to, '/projects/' || p_project_id,
      'project', p_project_id, 'project_state:' || p_project_id || ':' || p_to);
  end if;
end $$;

-- Each submission is a NEW immutable version; earlier versions are never touched.
create function public.submit_deliverable(
  p_deliverable_id uuid, p_kind public.deliverable_kind,
  p_file_id uuid default null, p_external_url text default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_d     public.deliverables%rowtype;
  v_ver   uuid;
  v_no    integer;
  v_owner uuid;
begin
  select * into v_d from public.deliverables where id = p_deliverable_id for update;
  if not found or not public.is_project_freelancer(v_d.project_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.project_is_writable(v_d.project_id) then
    raise exception 'project_closed' using errcode = '23514';
  end if;
  if v_d.state not in ('awaiting_submission', 'changes_requested') then
    raise exception 'not_accepting_submissions' using errcode = '23514';
  end if;
  if p_kind = 'file' and not exists (
    select 1 from public.project_files f
    where f.id = p_file_id and f.project_id = v_d.project_id and f.uploader_id = auth.uid()
      and f.deleted_at is null and f.storage_bucket = 'deliverables') then
    raise exception 'invalid_file' using errcode = '23514';
  end if;

  v_no := v_d.current_version_no + 1;
  insert into public.deliverable_versions (deliverable_id, version_no, submitter_id, kind, file_id, external_url, note)
  values (p_deliverable_id, v_no, auth.uid(), p_kind,
          case when p_kind = 'file' then p_file_id end,
          case when p_kind = 'link' then p_external_url end,
          nullif(btrim(p_note), ''))
  returning id into v_ver;

  update public.deliverables set state = 'submitted', current_version_no = v_no where id = p_deliverable_id;
  update public.projects set state = 'in_review'
   where id = v_d.project_id and state in ('active', 'revision_requested');

  perform public.log_activity(v_d.project_id, 'deliverable_submitted', 'deliverable', p_deliverable_id,
    'Version ' || v_no || ' submitted for "' || v_d.title || '"');
  select c.owner_id into v_owner from public.projects p join public.companies c on c.id = p.company_id
   where p.id = v_d.project_id;
  perform public.notify(v_owner, 'deliverable_submitted', 'Deliverable submitted',
    'Version ' || v_no || ' of "' || v_d.title || '" is ready for review', '/projects/' || v_d.project_id || '/deliverables',
    'deliverable', p_deliverable_id, 'deliverable_submitted:' || v_ver);
  return v_ver;
end $$;

create function public.review_deliverable(
  p_version_id uuid, p_decision public.review_decision, p_feedback text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_v   public.deliverable_versions%rowtype;
  v_d   public.deliverables%rowtype;
  v_rev uuid;
  v_freelancer uuid;
begin
  select * into v_v from public.deliverable_versions where id = p_version_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_d from public.deliverables where id = v_v.deliverable_id for update;
  if not public.is_project_company(v_d.project_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.project_is_writable(v_d.project_id) then
    raise exception 'project_closed' using errcode = '23514';
  end if;
  if v_d.state <> 'submitted' or v_v.version_no <> v_d.current_version_no then
    raise exception 'stale_version' using errcode = '23514';
  end if;

  insert into public.deliverable_reviews (version_id, reviewer_id, decision, feedback)
  values (p_version_id, auth.uid(), p_decision, nullif(btrim(p_feedback), ''))
  returning id into v_rev; -- CHECK requires real feedback when changes are requested

  update public.deliverables
     set state = case when p_decision = 'approved' then 'approved'::public.deliverable_state
                      else 'changes_requested'::public.deliverable_state end,
         approved_version_id = case when p_decision = 'approved' then p_version_id else approved_version_id end
   where id = v_d.id;
  if p_decision = 'changes_requested' then
    update public.projects set state = 'revision_requested'
     where id = v_d.project_id and state in ('active', 'in_review');
  end if;

  perform public.log_activity(v_d.project_id,
    case when p_decision = 'approved' then 'deliverable_approved'::public.activity_action
         else 'revision_requested'::public.activity_action end,
    'deliverable', v_d.id,
    case when p_decision = 'approved' then 'Version ' || v_v.version_no || ' approved'
         else 'Changes requested on version ' || v_v.version_no end);
  select p.freelancer_id into v_freelancer from public.projects p where p.id = v_d.project_id;
  perform public.notify(v_freelancer,
    case when p_decision = 'approved' then 'deliverable_approved'::public.notification_type
         else 'revision_requested'::public.notification_type end,
    case when p_decision = 'approved' then 'Deliverable approved' else 'Changes requested' end,
    '"' || v_d.title || '" version ' || v_v.version_no || ' was reviewed', '/projects/' || v_d.project_id || '/deliverables',
    'deliverable', v_d.id, 'deliverable_review:' || v_rev);
  return v_rev;
end $$;

-- ---------------------------------------------------------------------------
-- Client-callable functions (authenticated only).
-- ---------------------------------------------------------------------------
revoke execute on function public.notify(uuid, public.notification_type, text, text, text, text, uuid, text)
  from public, anon, authenticated;
revoke execute on function public.build_application_snapshot(uuid) from public, anon, authenticated;
revoke execute on function public.log_activity(uuid, public.activity_action, text, uuid, text)
  from public, anon, authenticated;

grant execute on function
  public.apply_to_job(uuid, text),
  public.open_application(uuid),
  public.update_application_status(uuid, public.application_status, text),
  public.hire_applicant(uuid),
  public.publish_job(uuid),
  public.close_job(uuid),
  public.set_project_state(uuid, public.project_state, text),
  public.submit_deliverable(uuid, public.deliverable_kind, uuid, text, text),
  public.review_deliverable(uuid, public.review_decision, text)
to authenticated;
