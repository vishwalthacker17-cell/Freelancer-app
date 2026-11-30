-- Migration 20: project workroom API (overview, tasks, milestones, files, deliverables, activity).
-- Additive. The tables, RLS policies, Storage policies, hire_applicant (one project per hired application),
-- set_project_state, submit_deliverable and review_deliverable already exist (migrations 4-10).
--
-- Access model: a project is visible to its hired freelancer and the company that OWNS it (company owner
-- account). Company team members do not exist as accounts yet, so "explicitly authorised company members"
-- is NOT supported: nobody else can ever be granted access through this API. Everyone else gets not_found.
-- Nothing here holds, releases or promises money: milestone amounts are agreed terms only.

-- ---------------------------------------------------------------------------
-- 1. More activity types (creation, reassignment, due dates, completion)
-- ---------------------------------------------------------------------------
alter type public.activity_action add value if not exists 'task_reassigned';
alter type public.activity_action add value if not exists 'task_due_changed';
alter type public.activity_action add value if not exists 'task_completed';
alter type public.activity_action add value if not exists 'milestone_created';
alter type public.activity_action add value if not exists 'project_dates_changed';

-- ---------------------------------------------------------------------------
-- 2. Snapshot: both parties' names and the start date are copied at creation (immutable afterwards)
-- ---------------------------------------------------------------------------
create function public.projects_snapshot_parties() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.scope_snapshot := new.scope_snapshot || jsonb_build_object(
    'company_name', (select c.name from public.companies c where c.id = new.company_id),
    'freelancer_name', (select p.display_name from public.profiles p where p.id = new.freelancer_id));
  if new.start_date is null and (new.scope_snapshot ->> 'start_date') ~ '^\d{4}-\d{2}-\d{2}$' then
    new.start_date := (new.scope_snapshot ->> 'start_date')::date;
  end if;
  return new;
end $$;
create trigger projects_snapshot_parties before insert on public.projects
  for each row execute function public.projects_snapshot_parties();

-- ---------------------------------------------------------------------------
-- 3. Cross-project references can never be stored (a task cannot point at another project's milestone, etc.)
-- ---------------------------------------------------------------------------
-- One function per table (each row type has different columns).
create function public.workroom_milestone_ref_ok(p_milestone uuid, p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_milestone is null or exists (select 1 from public.project_milestones m where m.id = p_milestone and m.project_id = p_project)
$$;
create function public.workroom_task_ref_ok(p_task uuid, p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_task is null or exists (select 1 from public.project_tasks t where t.id = p_task and t.project_id = p_project)
$$;
create function public.workroom_deliverable_ref_ok(p_deliverable uuid, p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_deliverable is null or exists (select 1 from public.deliverables d where d.id = p_deliverable and d.project_id = p_project)
$$;
revoke execute on function public.workroom_milestone_ref_ok(uuid, uuid), public.workroom_task_ref_ok(uuid, uuid),
  public.workroom_deliverable_ref_ok(uuid, uuid) from public, anon;
grant execute on function public.workroom_milestone_ref_ok(uuid, uuid), public.workroom_task_ref_ok(uuid, uuid),
  public.workroom_deliverable_ref_ok(uuid, uuid) to authenticated;

create function public.project_tasks_ref_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.workroom_milestone_ref_ok(new.milestone_id, new.project_id) then
    raise exception 'milestone belongs to another project' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger project_tasks_ref_guard before insert or update on public.project_tasks
  for each row execute function public.project_tasks_ref_guard();

create function public.project_files_ref_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.workroom_milestone_ref_ok(new.milestone_id, new.project_id) or not public.workroom_task_ref_ok(new.task_id, new.project_id) then
    raise exception 'file link belongs to another project' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger project_files_ref_guard before insert or update on public.project_files
  for each row execute function public.project_files_ref_guard();

create function public.deliverables_ref_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.workroom_milestone_ref_ok(new.milestone_id, new.project_id) or not public.workroom_task_ref_ok(new.task_id, new.project_id) then
    raise exception 'deliverable link belongs to another project' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger deliverables_ref_guard before insert or update on public.deliverables
  for each row execute function public.deliverables_ref_guard();

create function public.project_messages_ref_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.workroom_task_ref_ok(new.task_id, new.project_id) or not public.workroom_deliverable_ref_ok(new.deliverable_id, new.project_id) then
    raise exception 'message link belongs to another project' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger project_messages_ref_guard before insert or update on public.project_messages
  for each row execute function public.project_messages_ref_guard();

-- ---------------------------------------------------------------------------
-- 4. Milestone progression is explicit for every caller
--    not_started -> in_progress -> submitted -> approved | revision_requested
--    revision_requested -> in_progress | submitted.  approved is final.
--    The freelancer may only move the status (never terms); approval and change requests are the company's.
-- ---------------------------------------------------------------------------
create or replace function public.project_milestones_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_company boolean := public.is_privileged_session() or public.is_project_company(new.project_id);
begin
  if tg_op = 'UPDATE' then
    if not v_company
       and (new.status in ('approved', 'revision_requested')
            or (new.title, new.expected_output, new.due_date, new.amount_paise, new.terms_note, new.sort_order)
               is distinct from
               (old.title, old.expected_output, old.due_date, old.amount_paise, old.terms_note, old.sort_order)) then
      raise exception 'freelancers may only move a milestone to in progress or submitted' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'not_started' and new.status = 'in_progress')
      or (old.status = 'in_progress' and new.status = 'submitted')
      or (old.status = 'submitted' and new.status in ('approved', 'revision_requested'))
      or (old.status = 'revision_requested' and new.status in ('in_progress', 'submitted'))) then
      raise exception 'invalid milestone transition % -> %', old.status, new.status using errcode = '23514';
    end if;
    if v_company and old.status = 'approved'
          and (new.title, new.expected_output, new.due_date, new.amount_paise, new.terms_note)
              is distinct from (old.title, old.expected_output, old.due_date, old.amount_paise, old.terms_note) then
      raise exception 'an approved milestone is final' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Activity for every task/milestone change, and notifications for assignment and due dates
-- ---------------------------------------------------------------------------
create or replace function public.workroom_activity_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'project_tasks' then
    if tg_op = 'INSERT' then
      perform public.log_activity(new.project_id, 'task_created', 'task', new.id, 'Task created: ' || new.title);
      if new.assignee_id is not null and new.assignee_id is distinct from auth.uid() then
        perform public.notify(new.assignee_id, 'task_assigned', 'Task assigned', 'You were assigned "' || new.title || '"',
          '/projects/' || new.project_id || '/tasks', 'task', new.id, 'task_assigned:' || new.id || ':' || new.assignee_id);
      end if;
    else
      if new.status is distinct from old.status then
        perform public.log_activity(new.project_id, 'task_status_changed', 'task', new.id,
          'Task "' || new.title || '" moved from ' || old.status || ' to ' || new.status);
        if new.status = 'done' then
          perform public.log_activity(new.project_id, 'task_completed', 'task', new.id, 'Task completed: ' || new.title);
        end if;
      end if;
      if new.assignee_id is distinct from old.assignee_id then
        perform public.log_activity(new.project_id, 'task_reassigned', 'task', new.id, 'Task "' || new.title || '" was reassigned');
        if new.assignee_id is not null and new.assignee_id is distinct from auth.uid() then
          perform public.notify(new.assignee_id, 'task_assigned', 'Task assigned', 'You were assigned "' || new.title || '"',
            '/projects/' || new.project_id || '/tasks', 'task', new.id, 'task_assigned:' || new.id || ':' || new.assignee_id);
        end if;
      end if;
      if new.due_date is distinct from old.due_date then
        perform public.log_activity(new.project_id, 'task_due_changed', 'task', new.id,
          'Task "' || new.title || '" due date is now ' || coalesce(new.due_date::text, 'not set'));
        if new.assignee_id is not null and new.assignee_id is distinct from auth.uid() then
          perform public.notify(new.assignee_id, 'task_due_changed', 'Task due date changed',
            '"' || new.title || '" is now due ' || coalesce(new.due_date::text, 'on no set date'),
            '/projects/' || new.project_id || '/tasks', 'task', new.id, 'task_due:' || new.id || ':' || coalesce(new.due_date::text, 'none'));
        end if;
      end if;
    end if;
  elsif tg_table_name = 'project_milestones' then
    if tg_op = 'INSERT' then
      perform public.log_activity(new.project_id, 'milestone_created', 'milestone', new.id, 'Milestone created: ' || new.title);
    elsif new.status is distinct from old.status then
      perform public.log_activity(new.project_id, 'milestone_changed', 'milestone', new.id,
        'Milestone "' || new.title || '" is now ' || new.status);
      perform public.notify(
        case when auth.uid() = (select p.freelancer_id from public.projects p where p.id = new.project_id)
             then (select c.owner_id from public.projects p join public.companies c on c.id = p.company_id where p.id = new.project_id)
             else (select p.freelancer_id from public.projects p where p.id = new.project_id) end,
        'milestone_status_changed', 'Milestone updated', '"' || new.title || '" is now ' || new.status,
        '/projects/' || new.project_id || '/milestones', 'milestone', new.id, 'milestone:' || new.id || ':' || new.status || ':' || extract(epoch from now())::bigint);
    end if;
  elsif tg_table_name = 'project_files' then
    perform public.log_activity(new.project_id, 'file_uploaded', 'file', new.id, 'A file was uploaded');
  elsif tg_table_name = 'projects' then
    if tg_op = 'UPDATE' and new.state is distinct from old.state then
      perform public.log_activity(new.id, 'project_state_changed', 'project', new.id,
        'Project moved from ' || old.state || ' to ' || new.state);
    end if;
  end if;
  return null;
end $$;
create trigger project_milestones_activity_ins after insert on public.project_milestones
  for each row execute function public.workroom_activity_trigger();

-- ---------------------------------------------------------------------------
-- 6. Internal helper: a party's display label (company name or freelancer display name)
-- ---------------------------------------------------------------------------
create function public.project_party_name(p_project uuid, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when c.owner_id = p_user then c.name else (select pr.display_name from public.profiles pr where pr.id = p_user) end
  from public.projects p join public.companies c on c.id = p.company_id where p.id = p_project
$$;
revoke execute on function public.project_party_name(uuid, uuid) from public, anon, authenticated;

create function public.require_project_participant(p_project uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_project_participant(p_project) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end $$;
revoke execute on function public.require_project_participant(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Overview
-- ---------------------------------------------------------------------------
create function public.get_project_overview(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p        public.projects%rowtype;
  v_role   text;
  v_open   int; v_over int; v_ms_due int; v_ms_over int; v_wait int; v_tasks int; v_ms int;
  v_write  boolean;
  v_next   text;
  v_trans  jsonb := '[]'::jsonb;
begin
  perform public.require_project_participant(p_project);
  select * into p from public.projects where id = p_project;
  v_role := case when public.is_project_company(p_project) then 'company' else 'freelancer' end;
  v_write := p.state not in ('completed', 'cancelled');

  select count(*) filter (where status <> 'done'),
         count(*) filter (where status <> 'done' and due_date < current_date),
         count(*)
    into v_open, v_over, v_tasks from public.project_tasks where project_id = p_project;
  select count(*) filter (where status <> 'approved' and due_date is not null and due_date between current_date and current_date + 7),
         count(*) filter (where status <> 'approved' and due_date < current_date),
         count(*)
    into v_ms_due, v_ms_over, v_ms from public.project_milestones where project_id = p_project;
  select count(*) into v_wait from public.deliverables where project_id = p_project and state = 'submitted';

  if v_role = 'company' then
    v_trans := case p.state
      when 'setup' then '["active","cancelled"]'::jsonb
      when 'active' then '["in_review","completed","cancelled"]'::jsonb
      when 'in_review' then '["active","revision_requested","completed","cancelled"]'::jsonb
      when 'revision_requested' then '["active","in_review","cancelled"]'::jsonb
      else '[]'::jsonb end;
  end if;

  v_next := case
    when not v_write then 'none'
    when v_role = 'company' and p.state = 'setup' then 'activate'
    when v_role = 'company' and v_wait > 0 then 'review_deliverables'
    when v_role = 'company' and v_tasks = 0 then 'add_tasks'
    when v_role = 'company' then 'follow_progress'
    when p.state = 'setup' then 'wait_for_start'
    when p.state = 'revision_requested' then 'submit_changes'
    when p.state = 'in_review' or v_wait > 0 then 'wait_for_review'
    when v_open > 0 then 'work_on_tasks'
    else 'submit_deliverable' end;

  return jsonb_build_object(
    'project', jsonb_build_object(
      'id', p.id, 'title', p.title, 'state', p.state, 'start_date', p.start_date, 'due_date', p.due_date,
      'created_at', p.created_at, 'completed_at', p.completed_at, 'cancelled_at', p.cancelled_at, 'cancel_reason', p.cancel_reason,
      'application_id', p.application_id, 'job_id', p.job_id),
    'scope', p.scope_snapshot,
    'parties', jsonb_build_object(
      'company', jsonb_build_object('name', p.scope_snapshot ->> 'company_name',
                                    'user_id', (select c.owner_id from public.companies c where c.id = p.company_id)),
      'freelancer', jsonb_build_object('name', p.scope_snapshot ->> 'freelancer_name', 'user_id', p.freelancer_id)),
    'viewer', jsonb_build_object(
      'role', v_role, 'writable', v_write,
      'can_manage', v_role = 'company' and v_write,
      'next_states', v_trans),
    'progress', jsonb_build_object(
      'tasks_total', v_tasks, 'open_tasks', v_open, 'overdue_tasks', v_over,
      'milestones_total', v_ms, 'milestones_due_soon', v_ms_due, 'milestones_overdue', v_ms_over,
      'deliverables_waiting', v_wait),
    'next_action', v_next,
    'recent_activity', coalesce((
      select jsonb_agg(jsonb_build_object('action', a.action, 'summary', a.summary, 'at', a.created_at,
                                          'actor', public.project_party_name(p_project, a.actor_id)) order by a.created_at desc)
      from (select * from public.project_activity where project_id = p_project order by created_at desc limit 8) a), '[]'::jsonb));
end $$;

create function public.update_project_dates(p_project uuid, p_start date, p_due date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_project_company(p_project) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.project_is_writable(p_project) then
    raise exception 'project_closed' using errcode = '23514';
  end if;
  update public.projects set start_date = p_start, due_date = p_due where id = p_project;
  perform public.log_activity(p_project, 'project_dates_changed', 'project', p_project,
    'Project dates: start ' || coalesce(p_start::text, 'not set') || ', due ' || coalesce(p_due::text, 'not set'));
end $$;

-- ---------------------------------------------------------------------------
-- 8. Lists
-- ---------------------------------------------------------------------------
create function public.list_project_tasks(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_participant(p_project);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'title', t.title, 'description', t.description, 'status', t.status, 'priority', t.priority,
      'due_date', t.due_date, 'overdue', t.status <> 'done' and t.due_date < current_date,
      'assignee', case when t.assignee_id is null then null else jsonb_build_object(
         'id', t.assignee_id, 'name', public.project_party_name(p_project, t.assignee_id), 'is_me', t.assignee_id = auth.uid()) end,
      'milestone', (select jsonb_build_object('id', m.id, 'title', m.title) from public.project_milestones m where m.id = t.milestone_id),
      'comment_count', (select count(*) from public.project_messages c where c.task_id = t.id and c.deleted_at is null),
      'file_count', (select count(*) from public.project_files f where f.task_id = t.id and f.deleted_at is null),
      'created_at', t.created_at)
      order by case t.status when 'in_progress' then 0 when 'todo' then 1 when 'in_review' then 2 else 3 end,
               t.due_date nulls last, t.created_at)
    from public.project_tasks t where t.project_id = p_project), '[]'::jsonb);
end $$;

create function public.list_task_comments(p_task uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_project uuid;
begin
  select t.project_id into v_project from public.project_tasks t where t.id = p_task;
  if v_project is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.require_project_participant(v_project);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'at', c.created_at,
      'author', public.project_party_name(v_project, c.author_id), 'is_me', c.author_id = auth.uid()) order by c.created_at)
    from public.project_messages c where c.task_id = p_task and c.deleted_at is null), '[]'::jsonb);
end $$;

create function public.add_task_comment(p_task uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_project uuid; v_title text; v_id uuid; v_body text := btrim(coalesce(p_body, '')); v_other uuid;
begin
  select t.project_id, t.title into v_project, v_title from public.project_tasks t where t.id = p_task;
  if v_project is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.require_project_participant(v_project);
  if not public.project_is_writable(v_project) then raise exception 'project_closed' using errcode = '23514'; end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'invalid_comment' using errcode = '22023'; end if;
  insert into public.project_messages (project_id, author_id, body, task_id) values (v_project, auth.uid(), v_body, p_task)
    returning id into v_id;
  select case when p.freelancer_id = auth.uid() then c.owner_id else p.freelancer_id end into v_other
    from public.projects p join public.companies c on c.id = p.company_id where p.id = v_project;
  perform public.notify(v_other, 'project_message', 'New task comment', 'New comment on "' || v_title || '"',
    '/projects/' || v_project || '/tasks', 'task', p_task, 'task_comment:' || v_id);
  return v_id;
end $$;

create function public.list_project_milestones(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_participant(p_project);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'title', m.title, 'expected_output', m.expected_output, 'due_date', m.due_date, 'status', m.status,
      'overdue', m.status <> 'approved' and m.due_date < current_date,
      'amount_paise', m.amount_paise, 'terms_note', m.terms_note,
      'tasks_total', (select count(*) from public.project_tasks t where t.milestone_id = m.id),
      'tasks_done', (select count(*) from public.project_tasks t where t.milestone_id = m.id and t.status = 'done'))
      order by m.sort_order, m.due_date nulls last, m.created_at)
    from public.project_milestones m where m.project_id = p_project), '[]'::jsonb);
end $$;

create function public.list_project_files(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_write boolean;
begin
  perform public.require_project_participant(p_project);
  v_write := public.project_is_writable(p_project);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id, 'name', f.original_name, 'mime_type', f.mime_type, 'size_bytes', f.size_bytes, 'bucket', f.storage_bucket,
      'ref', f.storage_path, 'version_label', f.version_label, 'uploaded_at', f.created_at,
      'uploader', jsonb_build_object('name', public.project_party_name(p_project, f.uploader_id), 'is_me', f.uploader_id = auth.uid()),
      'task', (select jsonb_build_object('id', t.id, 'title', t.title) from public.project_tasks t where t.id = f.task_id),
      'milestone', (select jsonb_build_object('id', m.id, 'title', m.title) from public.project_milestones m where m.id = f.milestone_id),
      'in_deliverable', public.file_is_referenced(f.id),
      'can_remove', v_write and f.uploader_id = auth.uid() and not public.file_is_referenced(f.id))
      order by f.created_at desc)
    from public.project_files f where f.project_id = p_project and f.deleted_at is null), '[]'::jsonb);
end $$;

create function public.list_project_deliverables(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_participant(p_project);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', d.id, 'title', d.title, 'description', d.description, 'acceptance_criteria', d.acceptance_criteria,
      'due_date', d.due_date, 'state', d.state, 'current_version_no', d.current_version_no,
      'milestone', (select jsonb_build_object('id', m.id, 'title', m.title) from public.project_milestones m where m.id = d.milestone_id),
      'versions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', v.id, 'version_no', v.version_no, 'kind', v.kind, 'external_url', v.external_url, 'note', v.note,
          'submitted_at', v.submitted_at, 'submitter', public.project_party_name(p_project, v.submitter_id),
          'file', (select jsonb_build_object('id', f.id, 'name', f.original_name, 'ref', f.storage_path, 'bucket', f.storage_bucket,
                                             'size_bytes', f.size_bytes) from public.project_files f where f.id = v.file_id),
          'review', (select jsonb_build_object('decision', r.decision, 'feedback', r.feedback, 'at', r.created_at)
                     from public.deliverable_reviews r where r.version_id = v.id))
          order by v.version_no desc)
        from public.deliverable_versions v where v.deliverable_id = d.id), '[]'::jsonb))
      order by d.created_at)
    from public.deliverables d where d.project_id = p_project), '[]'::jsonb);
end $$;

create function public.list_project_activity(p_project uuid, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.require_project_participant(p_project);
  return jsonb_build_object(
    'has_more', (select count(*) from public.project_activity where project_id = p_project) > v_off + v_limit,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('action', a.action, 'summary', a.summary, 'at', a.created_at,
        'actor', public.project_party_name(p_project, a.actor_id)) order by a.created_at desc, a.id)
      from (select * from public.project_activity where project_id = p_project order by created_at desc, id limit v_limit offset v_off) a), '[]'::jsonb));
end $$;

grant execute on function
  public.get_project_overview(uuid),
  public.update_project_dates(uuid, date, date),
  public.list_project_tasks(uuid),
  public.list_task_comments(uuid),
  public.add_task_comment(uuid, text),
  public.list_project_milestones(uuid),
  public.list_project_files(uuid),
  public.list_project_deliverables(uuid),
  public.list_project_activity(uuid, int, int)
to authenticated;
