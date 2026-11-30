-- Migration 21: deliverable setup, submission and review loop. Additive (replaces submit_deliverable and the
-- deliverables list; adds change events, expected format, link allow-list and a single-version reader).
--
-- Unchanged and relied on: deliverable_versions and deliverable_reviews are append-only (versions are never edited,
-- overwritten or deleted, even by server sessions); a file used by a version cannot be removed; review_deliverable
-- records reviewer, time, decision and version, requires written feedback for changes and notifies the freelancer.
-- Approval records that the WORK was accepted for this project. It does not release, hold or guarantee any payment.

-- ---------------------------------------------------------------------------
-- 1. Expected format; safe display file names
-- ---------------------------------------------------------------------------
alter table public.deliverables add column expected_format text check (char_length(expected_format) <= 500);
grant insert (expected_format) on public.deliverables to authenticated;
-- Edits go through update_deliverable so every change is recorded with who made it and why.
revoke update on public.deliverables from authenticated;

alter table public.project_files add constraint project_files_safe_name
  check (original_name is null or (original_name !~ '[[:cntrl:]/\\]' and btrim(original_name) <> ''));

alter type public.activity_action add value if not exists 'deliverable_created';
alter type public.activity_action add value if not exists 'deliverable_changed';

-- ---------------------------------------------------------------------------
-- 2. Change events (append-only): the original agreed text stays recoverable
-- ---------------------------------------------------------------------------
create table public.deliverable_changes (
  id             uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.deliverables (id) on delete restrict,
  project_id     uuid not null references public.projects (id) on delete restrict,
  actor_id       uuid not null references public.profiles (id),
  reason         text not null check (char_length(btrim(reason)) between 5 and 500),
  before         jsonb not null,
  after          jsonb not null,
  created_at     timestamptz not null default now()
);
create index deliverable_changes_idx on public.deliverable_changes (deliverable_id, created_at);
alter table public.deliverable_changes enable row level security;
create trigger deliverable_changes_append_only before update or delete on public.deliverable_changes
  for each row execute function public.reject_modification();
grant select on public.deliverable_changes to authenticated;
create policy deliverable_changes_select on public.deliverable_changes for select to authenticated
  using (public.is_project_participant(project_id));

create function public.deliverables_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_activity(new.project_id, 'deliverable_created', 'deliverable', new.id, 'Deliverable defined: ' || new.title);
  return null;
end $$;
create trigger deliverables_activity after insert on public.deliverables
  for each row execute function public.deliverables_activity();

-- Company only. Changes the agreed text, date or links, and records who changed it, why, and before/after.
-- Refused once the deliverable is approved (final) or the project is closed.
create function public.update_deliverable(
  p_id uuid, p_title text, p_description text, p_acceptance text, p_expected_format text, p_due date,
  p_milestone uuid, p_task uuid, p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.deliverables%rowtype;
  v_before jsonb; v_after jsonb;
begin
  select * into d from public.deliverables where id = p_id for update;
  if not found or auth.uid() is null or not public.is_project_company(d.project_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.project_is_writable(d.project_id) then raise exception 'project_closed' using errcode = '23514'; end if;
  if d.state = 'approved' then raise exception 'deliverable_approved' using errcode = '23514'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 160 then raise exception 'invalid_title' using errcode = '22023'; end if;
  if not public.workroom_milestone_ref_ok(p_milestone, d.project_id) or not public.workroom_task_ref_ok(p_task, d.project_id) then
    raise exception 'link belongs to another project' using errcode = '23514';
  end if;
  v_before := jsonb_build_object('title', d.title, 'description', d.description, 'acceptance_criteria', d.acceptance_criteria,
    'expected_format', d.expected_format, 'due_date', d.due_date, 'milestone_id', d.milestone_id, 'task_id', d.task_id);
  v_after := jsonb_build_object('title', btrim(p_title), 'description', nullif(btrim(coalesce(p_description, '')), ''),
    'acceptance_criteria', nullif(btrim(coalesce(p_acceptance, '')), ''), 'expected_format', nullif(btrim(coalesce(p_expected_format, '')), ''),
    'due_date', p_due, 'milestone_id', p_milestone, 'task_id', p_task);
  if v_before = v_after then return; end if;
  -- once a version exists, changing the agreed text needs a recorded reason; the reason is always required
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  update public.deliverables set title = btrim(p_title), description = v_after ->> 'description',
    acceptance_criteria = v_after ->> 'acceptance_criteria', expected_format = v_after ->> 'expected_format',
    due_date = p_due, milestone_id = p_milestone, task_id = p_task where id = p_id;
  insert into public.deliverable_changes (deliverable_id, project_id, actor_id, reason, before, after)
  values (p_id, d.project_id, auth.uid(), btrim(p_reason), v_before, v_after);
  perform public.log_activity(d.project_id, 'deliverable_changed', 'deliverable', p_id, 'Deliverable changed: ' || btrim(p_title));
  perform public.notify((select p.freelancer_id from public.projects p where p.id = d.project_id), 'deliverable_submitted',
    'Deliverable changed', 'The agreed details of "' || left(btrim(p_title), 100) || '" were changed', '/projects/' || d.project_id || '/deliverables',
    'deliverable', p_id, 'deliverable_changed:' || p_id || ':' || extract(epoch from clock_timestamp())::bigint);
end $$;

-- ---------------------------------------------------------------------------
-- 3. External links: https and a named list of work-sharing hosts only
-- ---------------------------------------------------------------------------
create function public.deliverable_link_allowed(p_url text) returns boolean
language sql immutable set search_path = '' as $$
  select p_url is not null and char_length(p_url) <= 500 and lower(p_url) ~
    '^https://([a-z0-9-]+\.)*(figma\.com|github\.com|gitlab\.com|drive\.google\.com|docs\.google\.com|dropbox\.com|youtube\.com|youtu\.be|vimeo\.com|loom\.com|behance\.net|dribbble\.com|notion\.so|canva\.com)(/|\?|#|$)'
$$;
grant execute on function public.deliverable_link_allowed(text) to authenticated;

create or replace function public.submit_deliverable(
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
  if char_length(coalesce(p_note, '')) > 2000 then raise exception 'note_too_long' using errcode = '22023'; end if;
  if p_kind = 'file' and not exists (
    select 1 from public.project_files f
    where f.id = p_file_id and f.project_id = v_d.project_id and f.uploader_id = auth.uid()
      and f.deleted_at is null and f.storage_bucket = 'deliverables') then
    raise exception 'invalid_file' using errcode = '23514';
  end if;
  if p_kind = 'file' and exists (select 1 from public.deliverable_versions v where v.file_id = p_file_id) then
    raise exception 'file_already_submitted' using errcode = '23514'; -- a file belongs to one version only
  end if;
  if p_kind = 'link' and not public.deliverable_link_allowed(p_external_url) then
    raise exception 'link_not_allowed' using errcode = '23514';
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

-- ---------------------------------------------------------------------------
-- 4. Reading: full chronological history, current and approved markers, change events
-- ---------------------------------------------------------------------------
create or replace function public.list_project_deliverables(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_project_participant(p_project);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', d.id, 'title', d.title, 'description', d.description, 'acceptance_criteria', d.acceptance_criteria,
      'expected_format', d.expected_format, 'due_date', d.due_date, 'state', d.state, 'current_version_no', d.current_version_no,
      'approved_version_id', d.approved_version_id, 'created_at', d.created_at,
      'milestone', (select jsonb_build_object('id', m.id, 'title', m.title) from public.project_milestones m where m.id = d.milestone_id),
      'task', (select jsonb_build_object('id', t.id, 'title', t.title) from public.project_tasks t where t.id = d.task_id),
      'versions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', v.id, 'version_no', v.version_no, 'kind', v.kind, 'external_url', v.external_url, 'note', v.note,
          'submitted_at', v.submitted_at, 'submitter', public.project_party_name(p_project, v.submitter_id),
          'is_current', v.version_no = d.current_version_no, 'is_approved', v.id = d.approved_version_id,
          'file', (select jsonb_build_object('id', f.id, 'name', f.original_name, 'ref', f.storage_path, 'bucket', f.storage_bucket,
                                             'size_bytes', f.size_bytes, 'mime_type', f.mime_type) from public.project_files f where f.id = v.file_id),
          'review', (select jsonb_build_object('decision', r.decision, 'feedback', r.feedback, 'at', r.created_at,
                                               'reviewer', public.project_party_name(p_project, r.reviewer_id))
                     from public.deliverable_reviews r where r.version_id = v.id))
          order by v.version_no)
        from public.deliverable_versions v where v.deliverable_id = d.id), '[]'::jsonb),
      'changes', coalesce((
        select jsonb_agg(jsonb_build_object('at', c.created_at, 'by', public.project_party_name(p_project, c.actor_id),
                                            'reason', c.reason, 'before', c.before, 'after', c.after) order by c.created_at)
        from public.deliverable_changes c where c.deliverable_id = d.id), '[]'::jsonb))
      order by d.created_at)
    from public.deliverables d where d.project_id = p_project), '[]'::jsonb);
end $$;

-- One specific version, for the page that opens it (members only; anyone else gets not_found).
create function public.get_deliverable_version(p_version_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.deliverable_versions%rowtype;
  d public.deliverables%rowtype;
begin
  select * into v from public.deliverable_versions where id = p_version_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into d from public.deliverables where id = v.deliverable_id;
  perform public.require_project_participant(d.project_id);
  return jsonb_build_object(
    'deliverable', jsonb_build_object('id', d.id, 'title', d.title, 'state', d.state, 'project_id', d.project_id,
                                      'acceptance_criteria', d.acceptance_criteria, 'expected_format', d.expected_format),
    'version', jsonb_build_object(
      'id', v.id, 'version_no', v.version_no, 'kind', v.kind, 'external_url', v.external_url, 'note', v.note,
      'submitted_at', v.submitted_at, 'submitter', public.project_party_name(d.project_id, v.submitter_id),
      'is_current', v.version_no = d.current_version_no, 'is_approved', v.id = d.approved_version_id,
      'file', (select jsonb_build_object('id', f.id, 'name', f.original_name, 'ref', f.storage_path, 'bucket', f.storage_bucket,
                                         'size_bytes', f.size_bytes, 'mime_type', f.mime_type) from public.project_files f where f.id = v.file_id),
      'review', (select jsonb_build_object('decision', r.decision, 'feedback', r.feedback, 'at', r.created_at,
                                           'reviewer', public.project_party_name(d.project_id, r.reviewer_id))
                 from public.deliverable_reviews r where r.version_id = v.id)),
    'can_review', public.is_project_company(d.project_id) and public.project_is_writable(d.project_id)
                  and d.state = 'submitted' and v.version_no = d.current_version_no);
end $$;

grant execute on function public.update_deliverable(uuid, text, text, text, text, date, uuid, uuid, text),
  public.get_deliverable_version(uuid) to authenticated;
