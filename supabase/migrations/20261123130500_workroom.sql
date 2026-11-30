-- Migration 06: project workroom (tasks, milestones, files, deliverables,
-- versions, reviews, messages, activity). Current build slice: thin workroom.
-- Source: docs/DATA_MODEL.md sections 3.6, 9, 12.
--
-- Participants of a project = its hired freelancer + the owning company.
-- Closed (completed/cancelled) projects are read-only. Versions, reviews and
-- activity are append-only and bind every role, including the service role.

create function public.project_is_writable(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project and p.state not in ('completed', 'cancelled'))
$$;

create table public.project_milestones (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete restrict,
  title           text not null check (char_length(btrim(title)) between 1 and 160),
  expected_output text check (char_length(expected_output) <= 2000),
  due_date        date,
  status          public.milestone_status not null default 'not_started',
  -- Agreed project TERMS only. Nothing here holds, releases or guarantees money.
  amount_paise    bigint check (amount_paise is null or amount_paise > 0),
  terms_note      text check (char_length(terms_note) <= 500),
  sort_order      smallint not null default 0,
  created_by      uuid not null references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index project_milestones_idx on public.project_milestones (project_id, sort_order);
alter table public.project_milestones enable row level security;
create trigger project_milestones_set_updated_at before update on public.project_milestones
  for each row execute function public.set_updated_at();

create table public.project_tasks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete restrict,
  title       text not null check (char_length(btrim(title)) between 1 and 160),
  description text check (char_length(description) <= 4000),
  assignee_id uuid references public.profiles (id),
  due_date    date,
  priority    public.task_priority not null default 'normal',
  status      public.task_status not null default 'todo',
  milestone_id uuid references public.project_milestones (id) on delete set null,
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index project_tasks_status_idx on public.project_tasks (project_id, status);
create index project_tasks_assignee_idx on public.project_tasks (assignee_id, due_date);
alter table public.project_tasks enable row level security;
create trigger project_tasks_set_updated_at before update on public.project_tasks
  for each row execute function public.set_updated_at();

create table public.project_files (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete restrict,
  uploader_id   uuid not null references public.profiles (id),
  storage_bucket text not null check (storage_bucket in ('project-files', 'deliverables')),
  storage_path  text not null unique,
  original_name text check (char_length(original_name) <= 200), -- display only
  mime_type     text not null check (mime_type in (
                  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain',
                  'application/msword',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  'application/vnd.openxmlformats-officedocument.presentationml.presentation')),
  size_bytes    integer not null check (size_bytes between 1 and 26214400),
  task_id       uuid references public.project_tasks (id) on delete set null,
  milestone_id  uuid references public.project_milestones (id) on delete set null,
  version_label text check (char_length(version_label) <= 40),
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  check (storage_path like project_id::text || '/%')
);
create index project_files_idx on public.project_files (project_id, created_at desc);
alter table public.project_files enable row level security;

create table public.deliverables (
  id                  uuid primary key default gen_random_uuid(),
  project_id          uuid not null references public.projects (id) on delete restrict,
  task_id             uuid references public.project_tasks (id) on delete set null,
  milestone_id        uuid references public.project_milestones (id) on delete set null,
  title               text not null check (char_length(btrim(title)) between 1 and 160),
  description         text check (char_length(description) <= 4000),
  acceptance_criteria text check (char_length(acceptance_criteria) <= 4000),
  due_date            date,
  state               public.deliverable_state not null default 'awaiting_submission',
  current_version_no  integer not null default 0,
  approved_version_id uuid,
  created_by          uuid not null references public.profiles (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index deliverables_project_idx on public.deliverables (project_id);
alter table public.deliverables enable row level security;
create trigger deliverables_set_updated_at before update on public.deliverables
  for each row execute function public.set_updated_at();

create table public.deliverable_versions (
  id             uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.deliverables (id) on delete restrict,
  version_no     integer not null check (version_no >= 1),
  submitter_id   uuid not null references public.profiles (id),
  kind           public.deliverable_kind not null,
  file_id        uuid references public.project_files (id) on delete restrict,
  external_url   text check (external_url ~ '^https://' and char_length(external_url) <= 500),
  note           text check (char_length(note) <= 2000),
  submitted_at   timestamptz not null default now(),
  unique (deliverable_id, version_no),
  check ((kind = 'file' and file_id is not null and external_url is null)
      or (kind = 'link' and external_url is not null and file_id is null))
);
alter table public.deliverable_versions enable row level security;
create trigger deliverable_versions_append_only before update or delete on public.deliverable_versions
  for each row execute function public.reject_modification();

alter table public.deliverables
  add constraint deliverables_approved_version_fk
  foreign key (approved_version_id) references public.deliverable_versions (id);

create table public.deliverable_reviews (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid not null unique references public.deliverable_versions (id) on delete restrict,
  reviewer_id uuid not null references public.profiles (id),
  decision    public.review_decision not null,
  feedback    text check (char_length(feedback) <= 4000),
  created_at  timestamptz not null default now(),
  check (decision <> 'changes_requested' or char_length(btrim(coalesce(feedback, ''))) >= 10)
);
alter table public.deliverable_reviews enable row level security;
create trigger deliverable_reviews_append_only before update or delete on public.deliverable_reviews
  for each row execute function public.reject_modification();

create table public.project_messages (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete restrict,
  author_id      uuid not null references public.profiles (id),
  body           text not null check (char_length(btrim(body)) between 1 and 4000), -- plain text only
  task_id        uuid references public.project_tasks (id) on delete set null,
  deliverable_id uuid references public.deliverables (id) on delete set null,
  created_at     timestamptz not null default now(),
  edited_at      timestamptz,
  deleted_at     timestamptz
);
create index project_messages_idx on public.project_messages (project_id, created_at desc, id);
alter table public.project_messages enable row level security;

create table public.project_activity (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete restrict,
  actor_id    uuid,
  action      public.activity_action not null,
  entity_type text check (char_length(entity_type) <= 40),
  entity_id   uuid,
  summary     text not null check (char_length(summary) <= 200), -- safe text; no PII/URLs
  created_at  timestamptz not null default now()
);
create index project_activity_idx on public.project_activity (project_id, created_at desc);
alter table public.project_activity enable row level security;
create trigger project_activity_append_only before update or delete on public.project_activity
  for each row execute function public.reject_modification();

-- ---------------------------------------------------------------------------
-- Guards. These are invoker functions (current_user = the real caller).
-- ---------------------------------------------------------------------------

-- Closed projects are read-only for every child table.
create function public.workroom_write_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_project uuid;
begin
  if tg_op = 'DELETE' then
    v_project := old.project_id;
  else
    v_project := new.project_id;
  end if;
  if not public.project_is_writable(v_project) then
    raise exception 'project is closed and read-only' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
create trigger project_tasks_write_guard before insert or update or delete on public.project_tasks
  for each row execute function public.workroom_write_guard();
create trigger project_milestones_write_guard before insert or update or delete on public.project_milestones
  for each row execute function public.workroom_write_guard();
create trigger project_files_write_guard before insert or update on public.project_files
  for each row execute function public.workroom_write_guard();
create trigger deliverables_write_guard before insert or update on public.deliverables
  for each row execute function public.workroom_write_guard();
create trigger project_messages_write_guard before insert or update on public.project_messages
  for each row execute function public.workroom_write_guard();

-- Tasks: transitions + what a freelancer may change.
create function public.project_tasks_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.assignee_id is not null and not public.is_project_participant_user(new.project_id, new.assignee_id) then
    raise exception 'assignee must be a project participant' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.project_id is distinct from old.project_id or new.created_by is distinct from old.created_by then
      raise exception 'task project/creator are immutable' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'todo' and new.status = 'in_progress')
      or (old.status = 'in_progress' and new.status in ('todo', 'in_review'))
      or (old.status = 'in_review' and new.status in ('in_progress', 'done'))
      or (old.status = 'done' and new.status = 'in_progress')) then
      raise exception 'invalid task transition % -> %', old.status, new.status using errcode = '23514';
    end if;
    -- The freelancer may only move the status of tasks assigned to them.
    if not public.is_privileged_session() and not public.is_project_company(new.project_id) then
      if old.assignee_id is distinct from auth.uid()
         or (new.title, new.description, new.assignee_id, new.due_date, new.priority, new.milestone_id)
            is distinct from
            (old.title, old.description, old.assignee_id, old.due_date, old.priority, old.milestone_id) then
        raise exception 'freelancers can only change the status of their assigned tasks' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger project_tasks_guard before insert or update on public.project_tasks
  for each row execute function public.project_tasks_guard();

-- Milestones: the freelancer may only mark an in-progress milestone as submitted.
create function public.project_milestones_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and not public.is_privileged_session() and not public.is_project_company(new.project_id) then
    if not (old.status = 'in_progress' and new.status = 'submitted'
            and (new.title, new.expected_output, new.due_date, new.amount_paise, new.terms_note, new.sort_order)
                is not distinct from
                (old.title, old.expected_output, old.due_date, old.amount_paise, old.terms_note, old.sort_order)) then
      raise exception 'freelancers may only mark an in-progress milestone as submitted' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger project_milestones_guard before update on public.project_milestones
  for each row execute function public.project_milestones_guard();

-- Files: the row must exist BEFORE the upload (storage policy checks it);
-- a file referenced by a deliverable version can never be soft-deleted.
create function public.project_files_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.id, new.project_id, new.uploader_id, new.storage_bucket, new.storage_path, new.mime_type, new.size_bytes)
       is distinct from
       (old.id, old.project_id, old.uploader_id, old.storage_bucket, old.storage_path, old.mime_type, old.size_bytes) then
      raise exception 'file records are immutable except metadata' using errcode = '42501';
    end if;
    if new.deleted_at is not null and old.deleted_at is null and public.file_is_referenced(new.id) then
      raise exception 'file is referenced by a deliverable and cannot be removed' using errcode = '23503';
    end if;
  end if;
  return new;
end $$;
create trigger project_files_guard before update on public.project_files
  for each row execute function public.project_files_guard();

-- Messages: only the author edits/soft-deletes their own body.
create function public.project_messages_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.id, new.project_id, new.author_id, new.created_at, new.task_id, new.deliverable_id)
       is distinct from
       (old.id, old.project_id, old.author_id, old.created_at, old.task_id, old.deliverable_id) then
      raise exception 'message identity is immutable' using errcode = '42501';
    end if;
    if new.body is distinct from old.body then
      new.edited_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger project_messages_guard before update on public.project_messages
  for each row execute function public.project_messages_guard();

-- ---------------------------------------------------------------------------
-- Activity is written ONLY by these definer triggers (and RPCs), never by clients.
-- ---------------------------------------------------------------------------
create function public.log_activity(
  p_project uuid, p_action public.activity_action, p_entity_type text, p_entity uuid, p_summary text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.project_activity (project_id, actor_id, action, entity_type, entity_id, summary)
  values (p_project, auth.uid(), p_action, p_entity_type, p_entity, left(p_summary, 200))
$$;

create function public.workroom_activity_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'project_tasks' then
    if tg_op = 'INSERT' then
      perform public.log_activity(new.project_id, 'task_created', 'task', new.id, 'Task created: ' || new.title);
    elsif new.status is distinct from old.status then
      perform public.log_activity(new.project_id, 'task_status_changed', 'task', new.id,
        'Task "' || new.title || '" moved from ' || old.status || ' to ' || new.status);
    end if;
  elsif tg_table_name = 'project_milestones' then
    if tg_op = 'UPDATE' and new.status is distinct from old.status then
      perform public.log_activity(new.project_id, 'milestone_changed', 'milestone', new.id,
        'Milestone "' || new.title || '" is now ' || new.status);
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
create trigger project_tasks_activity after insert or update on public.project_tasks
  for each row execute function public.workroom_activity_trigger();
create trigger project_milestones_activity after update on public.project_milestones
  for each row execute function public.workroom_activity_trigger();
create trigger project_files_activity after insert on public.project_files
  for each row execute function public.workroom_activity_trigger();
create trigger projects_activity after update on public.projects
  for each row execute function public.workroom_activity_trigger();
