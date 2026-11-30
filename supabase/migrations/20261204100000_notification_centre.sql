-- Migration 23: in-app notification centre, preferences, reminders. Additive.
--
-- Notifications are created ONLY by trusted database code (triggers and reviewed functions through the internal
-- notify() helper, or the reminder function below). Clients choose no recipient: they can read their own rows, mark them
-- read, and set their own preferences. Content is hidden from a recipient who is no longer authorised to see what it is
-- about. Duplicate events are absorbed by the unique (recipient, dedupe key) constraint. This migration adds NO push or
-- e-mail delivery: nothing leaves the app, and no provider is configured.

alter type public.notification_type add value if not exists 'task_due_soon';

-- ---------------------------------------------------------------------------
-- 1. Categories (what a user can switch off)
-- ---------------------------------------------------------------------------
create function public.notification_category(p_type public.notification_type) returns text
language sql immutable set search_path = '' as $$
  select case p_type::text
    when 'new_matching_job' then 'matching_jobs'
    when 'application_status_changed' then 'application_updates'
    when 'job_scope_changed' then 'application_updates'
    when 'new_application' then 'new_applications'
    when 'job_deadline_approaching' then 'deadline_reminders'
    when 'task_due_soon' then 'deadline_reminders'
    when 'task_overdue' then 'deadline_reminders'
    when 'task_assigned' then 'tasks'
    when 'task_due_changed' then 'tasks'
    when 'project_message' then 'messages'
    when 'deliverable_submitted' then 'deliverables'
    when 'revision_requested' then 'deliverables'
    when 'deliverable_approved' then 'deliverables'
    when 'milestone_status_changed' then 'milestones'
    when 'project_completed' then 'project_status'
    when 'project_cancelled' then 'project_status'
    else 'other' end
$$;

create function public.notification_category_keys() returns text[]
language sql immutable set search_path = '' as $$
  select array['matching_jobs', 'application_updates', 'new_applications', 'deadline_reminders', 'tasks', 'messages', 'deliverables', 'milestones', 'project_status']
$$;

-- Preferences may only hold known category keys with boolean values.
create function public.user_preferences_prefs_valid() returns trigger
language plpgsql set search_path = '' as $$
declare k text;
begin
  for k in select jsonb_object_keys(new.notification_prefs) loop
    if not (k = any (public.notification_category_keys())) or jsonb_typeof(new.notification_prefs -> k) <> 'boolean' then
      raise exception 'invalid_notification_preference' using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;
create trigger user_preferences_prefs_valid before insert or update of notification_prefs on public.user_preferences
  for each row execute function public.user_preferences_prefs_valid();

-- Unwanted categories are never created: every insert path (notify(), the matching-job fan-out, reminders) passes here.
create function public.notifications_respect_preferences() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.user_preferences up
             where up.user_id = new.recipient_id
               and up.notification_prefs ->> public.notification_category(new.type) = 'false') then
    return null;
  end if;
  return new;
end $$;
create trigger notifications_respect_preferences before insert on public.notifications
  for each row execute function public.notifications_respect_preferences();

create function public.get_notification_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_prefs jsonb; k text; v_out jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select up.notification_prefs into v_prefs from public.user_preferences up where up.user_id = auth.uid();
  foreach k in array public.notification_category_keys() loop
    v_out := v_out || jsonb_build_object(k, coalesce((v_prefs ->> k)::boolean, true));
  end loop;
  return v_out;
end $$;

create function public.set_notification_preference(p_category text, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_category is null or not (p_category = any (public.notification_category_keys())) or p_enabled is null then
    raise exception 'invalid_notification_preference' using errcode = '22023';
  end if;
  insert into public.user_preferences (user_id, notification_prefs)
  values (auth.uid(), jsonb_build_object(p_category, p_enabled))
  on conflict (user_id) do update set notification_prefs = public.user_preferences.notification_prefs || jsonb_build_object(p_category, p_enabled);
end $$;

-- ---------------------------------------------------------------------------
-- 2. Authorisation of the thing a notification is about
-- ---------------------------------------------------------------------------
create function public.notification_accessible(p_user uuid, p_type text, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_id is null then true
    when p_type = 'project' then exists (
      select 1 from public.projects p join public.companies c on c.id = p.company_id
       where p.id = p_id and (p.freelancer_id = p_user or c.owner_id = p_user))
    when p_type = 'task' then exists (
      select 1 from public.project_tasks t join public.projects p on p.id = t.project_id join public.companies c on c.id = p.company_id
       where t.id = p_id and (p.freelancer_id = p_user or c.owner_id = p_user))
    when p_type = 'milestone' then exists (
      select 1 from public.project_milestones t join public.projects p on p.id = t.project_id join public.companies c on c.id = p.company_id
       where t.id = p_id and (p.freelancer_id = p_user or c.owner_id = p_user))
    when p_type = 'deliverable' then exists (
      select 1 from public.deliverables t join public.projects p on p.id = t.project_id join public.companies c on c.id = p.company_id
       where t.id = p_id and (p.freelancer_id = p_user or c.owner_id = p_user))
    when p_type = 'application' then exists (
      select 1 from public.applications a join public.jobs j on j.id = a.job_id join public.companies c on c.id = j.company_id
       where a.id = p_id and (a.freelancer_id = p_user or c.owner_id = p_user))
    when p_type = 'job' then exists (
      select 1 from public.jobs j join public.companies c on c.id = j.company_id
       where j.id = p_id and (c.owner_id = p_user
         or (j.state = 'open' and j.deadline_at > now())
         or exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = p_user)))
    else false end
$$;
grant execute on function public.notification_accessible(uuid, text, uuid) to authenticated; -- evaluated by the row policy

-- A recipient reads only notifications about things they may still access (also when querying the table directly).
drop policy notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()) and public.notification_accessible(recipient_id, entity_type, entity_id));

-- ---------------------------------------------------------------------------
-- 3. Reading and read state
-- ---------------------------------------------------------------------------
create function public.list_my_notifications(
  p_unread_only boolean default false, p_limit int default 25, p_before_at timestamptz default null, p_before_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_rows  jsonb; v_n int;
begin
  if auth.uid() is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select count(*) into v_n from public.notifications n
   where n.recipient_id = auth.uid() and (not coalesce(p_unread_only, false) or n.read_at is null)
     and (p_before_at is null or (n.created_at, n.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)));
  select coalesce(jsonb_agg(r order by (r ->> 'at') desc, r ->> 'id' desc), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'id', n.id, 'type', n.type, 'category', public.notification_category(n.type), 'at', n.created_at, 'read_at', n.read_at,
      'available', ok.v,
      -- content the recipient may no longer access is replaced by a neutral placeholder
      'title', case when ok.v then n.title else 'Update no longer available' end,
      'body', case when ok.v then n.body else 'This update is about something you can no longer open.' end,
      'route', case when ok.v then n.route end,
      'entity_type', case when ok.v then n.entity_type end) as r
    from public.notifications n
    cross join lateral (select public.notification_accessible(n.recipient_id, n.entity_type, n.entity_id) as v) ok
    where n.recipient_id = auth.uid() and (not coalesce(p_unread_only, false) or n.read_at is null)
      and (p_before_at is null or (n.created_at, n.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by n.created_at desc, n.id desc limit v_limit) t;
  return jsonb_build_object('items', v_rows, 'has_more', v_n > v_limit,
    'unread_count', (select count(*) from public.notifications n where n.recipient_id = auth.uid() and n.read_at is null));
end $$;

create function public.unread_notification_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.notifications n where n.recipient_id = auth.uid() and n.read_at is null
$$;

-- Own notification only; repeating it changes nothing.
create function public.mark_notification_read(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.notifications n where n.id = p_id and n.recipient_id = auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.notifications set read_at = coalesce(read_at, now()) where id = p_id and recipient_id = auth.uid() and read_at is null;
end $$;

create function public.mark_all_notifications_read() returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if auth.uid() is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.notifications set read_at = now() where recipient_id = auth.uid() and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

grant execute on function public.get_notification_preferences(), public.set_notification_preference(text, boolean),
  public.list_my_notifications(boolean, int, timestamptz, uuid), public.unread_notification_count(),
  public.mark_notification_read(uuid), public.mark_all_notifications_read() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reminders (deadline approaching, task due soon, task overdue)
--    Runs only when a scheduler calls it. It is NOT callable by app users; nothing schedules it automatically.
--    The backend owner enables the schedule explicitly (see docs/NOTIFICATIONS.md). Idempotent: each reminder has a
--    dedupe key per item and date, so running it every hour sends each reminder once.
-- ---------------------------------------------------------------------------
create function public.process_notification_reminders() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_jobs int; v_soon int; v_over int;
begin
  insert into public.notifications (recipient_id, type, title, body, route, entity_type, entity_id, dedupe_key)
  select c.owner_id, 'job_deadline_approaching', 'Application deadline approaching',
         left('"' || j.title || '" stops accepting applications on ' || to_char(j.deadline_at at time zone 'UTC', 'YYYY-MM-DD') || ' (UTC)', 200),
         '/company/jobs/' || j.id, 'job', j.id, 'deadline:' || j.id || ':' || to_char(j.deadline_at at time zone 'UTC', 'YYYY-MM-DD')
  from public.jobs j join public.companies c on c.id = j.company_id
  where j.state = 'open' and j.deadline_at > now() and j.deadline_at <= now() + interval '48 hours'
  on conflict (recipient_id, dedupe_key) do nothing;
  get diagnostics v_jobs = row_count;

  insert into public.notifications (recipient_id, type, title, body, route, entity_type, entity_id, dedupe_key)
  select t.assignee_id, 'task_due_soon', 'Task due soon', left('"' || t.title || '" is due on ' || t.due_date, 200),
         '/projects/' || t.project_id || '/tasks', 'task', t.id, 'task_due_soon:' || t.id || ':' || t.due_date
  from public.project_tasks t join public.projects p on p.id = t.project_id
  where t.assignee_id is not null and t.status <> 'done' and p.state not in ('completed', 'cancelled')
    and t.due_date between current_date and current_date + 1
  on conflict (recipient_id, dedupe_key) do nothing;
  get diagnostics v_soon = row_count;

  insert into public.notifications (recipient_id, type, title, body, route, entity_type, entity_id, dedupe_key)
  select t.assignee_id, 'task_overdue', 'Task overdue', left('"' || t.title || '" was due on ' || t.due_date, 200),
         '/projects/' || t.project_id || '/tasks', 'task', t.id, 'task_overdue:' || t.id || ':' || t.due_date
  from public.project_tasks t join public.projects p on p.id = t.project_id
  where t.assignee_id is not null and t.status <> 'done' and p.state not in ('completed', 'cancelled')
    and t.due_date < current_date
  on conflict (recipient_id, dedupe_key) do nothing;
  get diagnostics v_over = row_count;

  return jsonb_build_object('job_deadlines', v_jobs, 'tasks_due_soon', v_soon, 'tasks_overdue', v_over);
end $$;
revoke execute on function public.process_notification_reminders() from public, anon, authenticated;
