-- Migration 19: company application pipeline. Additive (create or replace of two read functions + one new read function).
--
--  1. list_job_applicants: richer, evidence-only rows (relevant skills = the applicant's submitted skills that the job
--     asks for; experience summary; portfolio availability) and per-status counts for the exact status tabs.
--     Order is ALWAYS applied date, newest first. There is no score, rank or "match" value anywhere.
--  2. get_application_project: the project (if any) linked to a hired application, owning company only.
--  3. list_my_jobs: adds new_count (applications still in status Applied) for Company Home deep links.
-- Notes: employer_private_notes keeps its existing owner-company-only RLS/grants (migration 4/8); the client reads
-- and writes it directly under that RLS, freelancers have no grant or policy on it.

create or replace function public.list_job_applicants(
  p_job_id uuid, p_status public.application_status default null, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_job   public.jobs%rowtype;
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_off   int := greatest(coalesce(p_offset, 0), 0);
  v_rows  jsonb;
  v_n     int;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'company' or not public.owns_job(p_job_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select j.* into v_job from public.jobs j where j.id = p_job_id;

  select count(*) into v_n from public.applications a where a.job_id = p_job_id and (p_status is null or a.status = p_status);
  select coalesce(jsonb_agg(r order by (r ->> 'applied_at') desc, r ->> 'application_id'), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
             'application_id', a.id, 'status', a.status, 'applied_at', a.created_at,
             'display_name', s.snapshot ->> 'display_name', 'headline', s.snapshot ->> 'headline',
             'city', s.snapshot ->> 'city',
             'experience_summary', nullif(btrim(coalesce(s.snapshot ->> 'experience_summary', '')), ''),
             'experience_count', jsonb_array_length(coalesce(s.snapshot -> 'experience', '[]'::jsonb)),
             'latest_role', (select x ->> 'title'
                             from jsonb_array_elements(coalesce(s.snapshot -> 'experience', '[]'::jsonb)) x
                             order by coalesce((x ->> 'is_current')::boolean, false) desc, x ->> 'start_date' desc nulls last
                             limit 1),
             'portfolio_count', jsonb_array_length(coalesce(s.snapshot -> 'portfolio', '[]'::jsonb)),
             'relevant_skills', coalesce((
               select jsonb_agg(e ->> 'name' order by e ->> 'name')
               from jsonb_array_elements(coalesce(s.snapshot -> 'skills', '[]'::jsonb)) e
               where (e ->> 'skill_id')::uuid in (select js.skill_id from public.job_skills js where js.job_id = p_job_id)), '[]'::jsonb),
             'skill_count', jsonb_array_length(coalesce(s.snapshot -> 'skills', '[]'::jsonb))) as r
    from public.applications a
    left join public.application_snapshots s on s.application_id = a.id
    where a.job_id = p_job_id and (p_status is null or a.status = p_status)
    order by a.created_at desc, a.id
    limit v_limit offset v_off) t;

  return jsonb_build_object(
    'job', jsonb_build_object('id', v_job.id, 'title', v_job.title, 'state', v_job.state, 'deadline_at', v_job.deadline_at,
                              'openings', v_job.openings, 'hires_count', v_job.hires_count),
    'total', v_n,
    'status_counts', jsonb_build_object(
      'all',         (select count(*) from public.applications a where a.job_id = p_job_id),
      'applied',     (select count(*) from public.applications a where a.job_id = p_job_id and a.status = 'applied'),
      'viewed',      (select count(*) from public.applications a where a.job_id = p_job_id and a.status = 'viewed'),
      'shortlisted', (select count(*) from public.applications a where a.job_id = p_job_id and a.status = 'shortlisted'),
      'rejected',    (select count(*) from public.applications a where a.job_id = p_job_id and a.status = 'rejected'),
      'hired',       (select count(*) from public.applications a where a.job_id = p_job_id and a.status = 'hired')),
    'items', v_rows,
    'has_more', v_off + v_limit < v_n);
end $$;

create function public.get_application_project(p_application_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_job uuid;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'company' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select a.job_id into v_job from public.applications a where a.id = p_application_id;
  if v_job is null or not public.owns_job(v_job) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return (select jsonb_build_object('id', p.id, 'state', p.state) from public.projects p where p.application_id = p_application_id);
end $$;

create or replace function public.list_my_jobs(
  p_state public.job_state default null, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_company uuid;
  v_limit   int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_off     int := greatest(coalesce(p_offset, 0), 0);
  v_total   int;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'company' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select c.id into v_company from public.companies c where c.owner_id = auth.uid();
  if v_company is null then
    return jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'has_more', false,
                              'counts', jsonb_build_object('draft', 0, 'open', 0, 'closed', 0, 'filled', 0));
  end if;
  select count(*) into v_total from public.jobs j
   where j.company_id = v_company and j.archived_at is null and (p_state is null or j.state = p_state);
  return jsonb_build_object(
    'total', v_total,
    'has_more', v_off + v_limit < v_total,
    'counts', jsonb_build_object(
      'draft',  (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'draft'),
      'open',   (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'open'),
      'closed', (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'closed'),
      'filled', (select count(*) from public.jobs j where j.company_id = v_company and j.archived_at is null and j.state = 'filled')),
    'items', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc, t.id)
      from (
        select j.id, j.title, j.state, j.deadline_at, j.published_at, j.created_at, j.city, j.is_remote,
               j.pay_type, j.pay_structure, j.pay_min_paise, j.pay_max_paise, j.openings, j.hires_count,
               (select count(*) from public.applications a where a.job_id = j.id) as application_count,
               (select count(*) from public.applications a where a.job_id = j.id and a.status = 'applied') as new_count,
               (j.state = 'open' and j.deadline_at > now()) as accepting_applications
        from public.jobs j
        where j.company_id = v_company and j.archived_at is null and (p_state is null or j.state = p_state)
        order by j.created_at desc, j.id
        limit v_limit offset v_off) t), '[]'::jsonb));
end $$;

grant execute on function public.get_application_project(uuid) to authenticated;
