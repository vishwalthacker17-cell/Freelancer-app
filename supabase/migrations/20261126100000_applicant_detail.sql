-- Migration 15: employer-facing applicant list and detail. Additive.
-- Source: docs/RLS_MATRIX.md (applications), docs/DATA_MODEL.md section 7; PRD 3.2 (contact only after apply).
--
--  1. Snapshot v2: no authentication e-mail, adds skill sectors/status and the
--     portfolio redaction flag. (Existing v1 snapshots are append-only and unchanged;
--     the detail view below never returns the e-mail from any snapshot version.)
--  2. get_applicant_detail(application): ONE authorised read for the company that
--     OWNS the job (company owner only: no team accounts exist). It returns only the
--     submitted snapshot, the exact submitted CV reference, the application note,
--     the job's skill requirements and the status history. It never returns the
--     account e-mail, age, legal name, PAN/verification data, private employer
--     notes or any project/message data, and it computes which actions are allowed.
--  3. list_job_applicants(job): the same ownership rule, minimal row data, newest first.
-- Anyone else (other company, freelancer, anon, a candidate who never applied)
-- gets `not_found` and no information about whether the application exists.

-- ---------------------------------------------------------------------------
-- 1. Snapshot v2
-- ---------------------------------------------------------------------------
alter table public.application_snapshots alter column schema_version set default 2;

create or replace function public.build_application_snapshot(p_freelancer uuid) returns jsonb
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
      select jsonb_agg(jsonb_build_object(
               'skill_id', s.id, 'name', s.name, 'status', s.status, 'level', fs.level, 'years', fs.years,
               'sectors', coalesce((select jsonb_agg(ind.name order by ind.name)
                                    from public.freelancer_skill_sectors ss
                                    join public.industries ind on ind.id = ss.industry_id
                                    where ss.freelancer_id = fs.freelancer_id and ss.skill_id = fs.skill_id), '[]'::jsonb))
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
               'problem_brief', i.problem_brief, 'deliverables_text', i.deliverables_text, 'tools', i.tools,
               'outcome', case when i.outcome_confirmed then i.outcome end, 'public_url', i.public_url,
               'is_redacted', i.is_redacted, 'period_start', i.period_start, 'period_end', i.period_end,
               'skills', coalesce((select jsonb_agg(s2.name order by s2.name)
                                   from public.portfolio_item_skills pis join public.skills s2 on s2.id = pis.skill_id
                                   where pis.item_id = i.id), '[]'::jsonb),
               'media_ids', coalesce((select jsonb_agg(m.id) from public.portfolio_media m where m.item_id = i.id),
                                     '[]'::jsonb))
             order by i.sort_order)
      from public.portfolio_items i
      where i.freelancer_id = p_freelancer and i.archived_at is null and i.visibility <> 'private'), '[]'::jsonb),
    -- Contact details are shared with the company the freelancer applies to. The
    -- authentication e-mail is NOT part of it (no separate contact e-mail exists yet).
    'contact', jsonb_build_object('phone', pr.phone)
  )
  from public.profiles p
  join public.freelancer_profiles fp on fp.freelancer_id = p.id
  join public.freelancer_private pr on pr.freelancer_id = p.id
  where p.id = p_freelancer
$$;

-- ---------------------------------------------------------------------------
-- 2. Applicant detail
-- ---------------------------------------------------------------------------
create function public.get_applicant_detail(p_application_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_app  public.applications%rowtype;
  v_job  public.jobs%rowtype;
  v_snap jsonb;
  v_cv   public.cv_versions%rowtype;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'company' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select a.* into v_app from public.applications a where a.id = p_application_id;
  if not found or not public.owns_job(v_app.job_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select j.* into v_job from public.jobs j where j.id = v_app.job_id;
  select coalesce(s.snapshot, '{}'::jsonb) into v_snap from public.application_snapshots s where s.application_id = v_app.id;
  v_snap := coalesce(v_snap, '{}'::jsonb);
  select cv.* into v_cv from public.cv_versions cv where cv.id = v_app.cv_version_id;

  return jsonb_build_object(
    'application', jsonb_build_object(
      'id', v_app.id, 'status', v_app.status, 'note', v_app.note,
      'applied_at', v_app.created_at, 'viewed_at', v_app.viewed_at, 'decided_at', v_app.decided_at,
      'project_id', (select p.id from public.projects p where p.application_id = v_app.id)),
    'actions', jsonb_build_object(
      'can_shortlist', v_app.status = 'viewed',
      'can_reject', v_app.status in ('applied', 'viewed', 'shortlisted'),
      'can_hire', v_app.status in ('applied', 'viewed', 'shortlisted')
                  and v_job.state = 'open' and v_job.hires_count < v_job.openings),
    'job', jsonb_build_object(
      'id', v_job.id, 'title', v_job.title, 'state', v_job.state, 'city', v_job.city, 'is_remote', v_job.is_remote,
      'openings', v_job.openings, 'hires_count', v_job.hires_count,
      'skills', coalesce((
        select jsonb_agg(jsonb_build_object('skill_id', s.id, 'name', s.name, 'requirement', js.requirement,
                                            'category', ind.name)
                         order by js.requirement, s.name)
        from public.job_skills js
        join public.skills s on s.id = js.skill_id
        left join public.industries ind on ind.id = s.industry_id
        where js.job_id = v_job.id), '[]'::jsonb)),
    'candidate', jsonb_build_object(
      'display_name', v_snap ->> 'display_name',
      'headline', v_snap ->> 'headline',
      'summary', v_snap ->> 'summary',
      'city', v_snap ->> 'city',
      'employment_status', v_snap ->> 'employment_status',
      'experience_summary', v_snap ->> 'experience_summary',
      'availability_note', v_snap ->> 'availability_note',
      'skills', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'skill_id', e ->> 'skill_id', 'name', e ->> 'name', 'status', e ->> 'status',
                 'level', e -> 'level', 'years', e -> 'years', 'sectors', coalesce(e -> 'sectors', '[]'::jsonb),
                 'category', ind.name)
               order by ind.name nulls last, e ->> 'name')
        from jsonb_array_elements(coalesce(v_snap -> 'skills', '[]'::jsonb)) e
        left join public.skills s on s.id = (e ->> 'skill_id')::uuid
        left join public.industries ind on ind.id = s.industry_id), '[]'::jsonb),
      -- newest first: current roles, then by start date
      'experience', coalesce((
        select jsonb_agg(x order by coalesce((x ->> 'is_current')::boolean, false) desc, x ->> 'start_date' desc)
        from jsonb_array_elements(coalesce(v_snap -> 'experience', '[]'::jsonb)) x), '[]'::jsonb),
      'portfolio', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', p ->> 'item_id', 'title', p ->> 'title', 'summary', p ->> 'summary',
                 'contribution_role', p ->> 'contribution_role', 'problem_brief', p ->> 'problem_brief',
                 'deliverables_text', p ->> 'deliverables_text', 'tools', coalesce(p -> 'tools', '[]'::jsonb),
                 'outcome', p ->> 'outcome', 'public_url', p ->> 'public_url',
                 'is_redacted', coalesce((p ->> 'is_redacted')::boolean, false),
                 'period_start', p ->> 'period_start', 'period_end', p ->> 'period_end',
                 'skills', coalesce(p -> 'skills', '[]'::jsonb),
                 -- a storage reference is returned only when Storage itself would allow the read
                 'media', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'id', m.id, 'kind', m.kind, 'mime_type', m.mime_type,
                            'ref', case when public.company_can_read_portfolio_path(m.storage_path) then m.storage_path end)
                          order by m.created_at)
                   from public.portfolio_media m
                   where m.id::text in (select jsonb_array_elements_text(coalesce(p -> 'media_ids', '[]'::jsonb)))), '[]'::jsonb)))
        from jsonb_array_elements(coalesce(v_snap -> 'portfolio', '[]'::jsonb)) p), '[]'::jsonb),
      -- contact as at the time of the application, shared because they applied to THIS company
      'contact', jsonb_build_object('phone', v_snap -> 'contact' ->> 'phone')),
    -- the exact CV version selected for this application
    'cv', jsonb_build_object(
      'id', v_cv.id, 'original_name', v_cv.original_name, 'mime_type', v_cv.mime_type,
      'size_bytes', v_cv.size_bytes, 'uploaded_at', v_cv.created_at, 'ref', v_cv.storage_path),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status, 'reason', h.reason, 'at', h.created_at)
                       order by h.created_at)
      from public.application_status_history h where h.application_id = v_app.id), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- 3. Applicant list (minimal row data, newest first, paginated)
-- ---------------------------------------------------------------------------
create function public.list_job_applicants(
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
  select coalesce(jsonb_agg(r order by (r ->> 'applied_at') desc), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
             'application_id', a.id, 'status', a.status, 'applied_at', a.created_at,
             'display_name', s.snapshot ->> 'display_name', 'headline', s.snapshot ->> 'headline',
             'city', s.snapshot ->> 'city') as r
    from public.applications a
    left join public.application_snapshots s on s.application_id = a.id
    where a.job_id = p_job_id and (p_status is null or a.status = p_status)
    order by a.created_at desc, a.id
    limit v_limit offset v_off) t;

  return jsonb_build_object(
    'job', jsonb_build_object('id', v_job.id, 'title', v_job.title, 'state', v_job.state,
                              'openings', v_job.openings, 'hires_count', v_job.hires_count),
    'total', v_n,
    'items', v_rows,
    'has_more', v_off + v_limit < v_n);
end $$;

grant execute on function public.get_applicant_detail(uuid) to authenticated;
grant execute on function public.list_job_applicants(uuid, public.application_status, int, int) to authenticated;
