-- Migration 22: project discussion API and activity entity references. Additive.
--
-- Messages are plain text, visible only to the project's two parties (hired freelancer + owning company owner).
-- Applicants who were not hired, other companies, moderators and anonymous callers get not_found. There is no
-- messaging outside a project. Messages can be attached to a task or a deliverable of the SAME project.
-- Edit and delete are the author's own, only while the project is writable; a deleted message is blanked in
-- storage and shown as a "deleted" placeholder. Activity stays append-only and trigger-written (unchanged).

alter table public.project_messages add column client_id uuid;
-- A retry of the same send (lost response) returns the first message instead of posting a duplicate.
create unique index project_messages_client_idx on public.project_messages (author_id, client_id) where client_id is not null;

-- ---------------------------------------------------------------------------
-- Send / edit / delete
-- ---------------------------------------------------------------------------
create function public.send_project_message(
  p_project uuid, p_body text, p_task uuid default null, p_deliverable uuid default null, p_client_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_body  text := btrim(coalesce(p_body, ''));
  v_id    uuid;
  v_other uuid;
  v_title text;
begin
  perform public.require_project_participant(p_project);
  if not public.project_is_writable(p_project) then raise exception 'project_closed' using errcode = '23514'; end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'invalid_message' using errcode = '22023'; end if;
  if p_client_id is not null then
    select m.id into v_id from public.project_messages m where m.author_id = auth.uid() and m.client_id = p_client_id;
    if found then return v_id; end if;
  end if;
  if not public.workroom_task_ref_ok(p_task, p_project) or not public.workroom_deliverable_ref_ok(p_deliverable, p_project) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.project_messages (project_id, author_id, body, task_id, deliverable_id, client_id, created_at)
  values (p_project, auth.uid(), v_body, p_task, p_deliverable, p_client_id, clock_timestamp()) returning id into v_id; -- strictly ordered, even inside one transaction
  select case when p.freelancer_id = auth.uid() then c.owner_id else p.freelancer_id end into v_other
    from public.projects p join public.companies c on c.id = p.company_id where p.id = p_project;
  -- at most one "new message" notification per recipient and project every 10 minutes (no spam, no message text)
  perform public.notify(v_other, 'project_message', 'New project message', 'There is a new message in a project you are part of',
    '/projects/' || p_project || '/discussion', 'project', p_project,
    'project_message:' || p_project || ':' || v_other || ':' || (extract(epoch from now())::bigint / 600));
  return v_id;
end $$;

create function public.edit_project_message(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.project_messages%rowtype;
  v_body text := btrim(coalesce(p_body, ''));
begin
  select * into m from public.project_messages where id = p_id for update;
  if not found or m.author_id is distinct from auth.uid() or m.deleted_at is not null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform public.require_project_participant(m.project_id);
  if not public.project_is_writable(m.project_id) then raise exception 'project_closed' using errcode = '23514'; end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'invalid_message' using errcode = '22023'; end if;
  if v_body is distinct from m.body then
    update public.project_messages set body = v_body where id = p_id; -- the guard trigger stamps edited_at
  end if;
end $$;

create function public.delete_project_message(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.project_messages%rowtype;
begin
  select * into m from public.project_messages where id = p_id for update;
  if not found or m.author_id is distinct from auth.uid() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform public.require_project_participant(m.project_id);
  if not public.project_is_writable(m.project_id) then raise exception 'project_closed' using errcode = '23514'; end if;
  if m.deleted_at is null then
    update public.project_messages set body = '[deleted]', deleted_at = now() where id = p_id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- List (newest first, keyset pagination). p_task / p_deliverable narrow it to one item's thread.
-- Deleted messages come back as placeholders without their text.
-- ---------------------------------------------------------------------------
create function public.list_project_messages(
  p_project uuid, p_task uuid default null, p_deliverable uuid default null,
  p_before_at timestamptz default null, p_before_id uuid default null, p_limit int default 30
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 30), 1), 50);
  v_rows  jsonb;
  v_n     int;
begin
  perform public.require_project_participant(p_project);
  select count(*) into v_n from public.project_messages m
   where m.project_id = p_project and (p_task is null or m.task_id = p_task) and (p_deliverable is null or m.deliverable_id = p_deliverable)
     and (p_before_at is null or (m.created_at, m.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)));
  select coalesce(jsonb_agg(r order by (r ->> 'at') desc, r ->> 'id' desc), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'id', m.id, 'at', m.created_at, 'edited_at', m.edited_at, 'deleted', m.deleted_at is not null,
      'body', case when m.deleted_at is null then m.body end,
      'author', public.project_party_name(p_project, m.author_id), 'is_me', m.author_id = auth.uid(),
      'task', (select jsonb_build_object('id', t.id, 'title', t.title) from public.project_tasks t where t.id = m.task_id),
      'deliverable', (select jsonb_build_object('id', d.id, 'title', d.title) from public.deliverables d where d.id = m.deliverable_id)) as r
    from public.project_messages m
    where m.project_id = p_project and (p_task is null or m.task_id = p_task) and (p_deliverable is null or m.deliverable_id = p_deliverable)
      and (p_before_at is null or (m.created_at, m.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by m.created_at desc, m.id desc limit v_limit) t;
  return jsonb_build_object('items', v_rows, 'has_more', v_n > v_limit);
end $$;

-- ---------------------------------------------------------------------------
-- Activity: add the entity reference (type + id) to each event. Same safe summaries as before.
-- ---------------------------------------------------------------------------
create or replace function public.list_project_activity(p_project uuid, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.require_project_participant(p_project);
  return jsonb_build_object(
    'has_more', (select count(*) from public.project_activity where project_id = p_project) > v_off + v_limit,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('action', a.action, 'summary', a.summary, 'at', a.created_at,
        'actor', public.project_party_name(p_project, a.actor_id), 'entity_type', a.entity_type, 'entity_id', a.entity_id)
        order by a.created_at desc, a.id)
      from (select * from public.project_activity where project_id = p_project order by created_at desc, id limit v_limit offset v_off) a), '[]'::jsonb));
end $$;

grant execute on function public.send_project_message(uuid, text, uuid, uuid, uuid), public.edit_project_message(uuid, text),
  public.delete_project_message(uuid), public.list_project_messages(uuid, uuid, uuid, timestamptz, uuid, int) to authenticated;
