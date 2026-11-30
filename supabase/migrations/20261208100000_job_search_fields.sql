-- Migration: job search matches every field a freelancer expects. Additive and backwards compatible.
--
-- Problem (bug report "Find Jobs search is not working"): search_open_jobs() matched the query only as ONE phrase in
-- the title / company / skill name, or as whole words in the title+description text vector. So "UI Designer" did not
-- find "Senior UI/UX Designer", and the job's category, role, job type, experience level, location and remote status
-- were not searchable at all ("Remote", "Part-time", "Marketing", "Finance" found little or nothing).
--
-- Fix: a small helper, job_matches_search(), is OR-ed into the existing condition. It splits the query into words
-- (case-insensitive, extra spaces ignored); a job matches when EVERY word starts a word in at least one of: title,
-- description, company name, a skill, industry, role, job type, experience level, city, "remote" (remote jobs) or
-- "on-site"/"onsite" (jobs with a city that are not remote). Query characters are always matched literally.
-- Every result the old condition returned is still returned (the old branches are kept), so nothing is lost; only
-- the matching is broadened. SECURITY INVOKER: row-level security still decides which jobs are visible, and only
-- fields freelancers can already read on an open job are compared. No table, column or policy changes.
--
-- Review before applying to the hosted project (supabase db push / migration workflow); verified in the local
-- PGlite harness (supabase/tests/database/002_security_behaviour.test.sql, section 14b).

create function public.job_matches_search(p_job_id uuid, p_query text)
returns boolean
language sql stable set search_path = '' as $$
  select coalesce(bool_and(w.hit), false)
  from (
    select exists (
      select 1
      from public.jobs j
      join public.companies c on c.id = j.company_id
      left join public.industries i on i.id = j.industry_id
      left join public.job_roles r on r.id = j.role_id
      where j.id = p_job_id
        and (   j.title ~* t.re
             or coalesce(j.description, '') ~* t.re
             or c.name ~* t.re
             or coalesce(i.name, '') ~* t.re
             or coalesce(r.name, '') ~* t.re
             or replace(j.job_type::text, '_', ' ') ~* t.re
             or replace(j.job_type::text, '_', '-') ~* t.re
             or replace(j.experience_level::text, '_', ' ') ~* t.re
             or coalesce(j.city, '') ~* t.re
             or (j.is_remote and 'remote' ~* t.re)
             or (not j.is_remote and j.city is not null and 'on-site onsite' ~* t.re)
             or exists (select 1 from public.job_skills js join public.skills s on s.id = js.skill_id
                        where js.job_id = j.id and s.name ~* t.re))
    ) as hit
    from (
      -- Word-start match: each word must begin a word in the field, so "copywri" finds "copywriter" but a stray letter
      -- such as "b" does not match inside other words. Every non-alphanumeric character is escaped with a backslash,
      -- so the query is always matched literally, never as a pattern.
      select '(^|[^[:alnum:]])' || regexp_replace(tok, '([^[:alnum:]])', '\\\1', 'g') as re
      from regexp_split_to_table(btrim(left(coalesce(p_query, ''), 80)), '\s+') as tok
      where tok <> ''
    ) t
  ) w;
$$;

grant execute on function public.job_matches_search(uuid, text) to authenticated;

create or replace function public.search_open_jobs(
  p_query              text default null,
  p_industry_ids       int[] default null,
  p_role_ids           int[] default null,
  p_pay_type           public.pay_type default null,
  p_pay_min_paise      bigint default null,
  p_pay_max_paise      bigint default null,
  p_city               text default null,
  p_remote_only        boolean default false,
  p_job_types          public.job_type[] default null,
  p_levels             public.experience_level[] default null,
  p_posted_within_days int default null,
  p_sort               text default 'newest',
  p_limit              int default 20,
  p_offset             int default 0
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_q      text := nullif(btrim(left(coalesce(p_query, ''), 80)), '');
  v_like   text;
  v_city   text := nullif(btrim(left(coalesce(p_city, ''), 80)), '');
  v_clike  text;
  v_limit  int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_off    int := least(greatest(coalesce(p_offset, 0), 0), 5000);
  v_total  int;
  v_items  jsonb;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_sort not in ('newest', 'highest_pay') then
    raise exception 'invalid_sort' using errcode = '22023';
  end if;
  if (p_sort = 'highest_pay' or p_pay_min_paise is not null or p_pay_max_paise is not null) and p_pay_type is null then
    raise exception 'pay_type_required' using errcode = '22023';
  end if;
  if (p_pay_min_paise is not null and p_pay_min_paise < 0) or (p_pay_max_paise is not null and p_pay_max_paise < 0)
     or (p_pay_min_paise is not null and p_pay_max_paise is not null and p_pay_min_paise > p_pay_max_paise) then
    raise exception 'invalid_pay_range' using errcode = '22023';
  end if;
  if p_posted_within_days is not null and p_posted_within_days not in (1, 7, 30) then
    raise exception 'invalid_posted_within' using errcode = '22023';
  end if;
  if p_remote_only and v_city is not null then
    raise exception 'city_and_remote_conflict' using errcode = '22023';
  end if;
  v_like  := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_clike := '%' || replace(replace(replace(coalesce(v_city, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  with f as (
    select j.id, j.company_id, c.name as company_name, public.company_badge(j.company_id) as company_badge,
           j.title, j.industry_id, j.role_id, j.experience_level, j.job_type, j.pay_type, j.pay_structure,
           j.pay_min_paise, j.pay_max_paise, j.city, j.is_remote, j.deadline_at, j.published_at,
           coalesce(j.pay_max_paise, j.pay_min_paise) as pay_top
    from public.jobs j
    join public.companies c on c.id = j.company_id
    where j.state = 'open' and j.deadline_at > now()
      and (v_q is null
           or j.search @@ websearch_to_tsquery('simple', v_q)
           or j.title ilike v_like
           or c.name ilike v_like
           or exists (select 1 from public.job_skills js join public.skills s on s.id = js.skill_id
                      where js.job_id = j.id and s.name ilike v_like)
           or public.job_matches_search(j.id, v_q))
      and (p_industry_ids is null or cardinality(p_industry_ids) = 0 or j.industry_id = any (p_industry_ids))
      and (p_role_ids is null or cardinality(p_role_ids) = 0 or j.role_id = any (p_role_ids))
      and (p_pay_type is null or j.pay_type = p_pay_type)
      and (p_pay_min_paise is null or coalesce(j.pay_max_paise, j.pay_min_paise) >= p_pay_min_paise)
      and (p_pay_max_paise is null or j.pay_min_paise <= p_pay_max_paise)
      and (v_city is null or j.city ilike v_clike)
      and (not coalesce(p_remote_only, false) or j.is_remote)
      and (p_job_types is null or cardinality(p_job_types) = 0 or j.job_type = any (p_job_types))
      and (p_levels is null or cardinality(p_levels) = 0 or j.experience_level = any (p_levels))
      and (p_posted_within_days is null or j.published_at >= now() - make_interval(days => p_posted_within_days))
  )
  select (select count(*) from f),
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', t.id, 'company_id', t.company_id, 'company_name', t.company_name, 'company_badge', t.company_badge,
                    'title', t.title, 'industry_id', t.industry_id, 'role_id', t.role_id,
                    'experience_level', t.experience_level, 'job_type', t.job_type, 'pay_type', t.pay_type,
                    'pay_structure', t.pay_structure, 'pay_min_paise', t.pay_min_paise, 'pay_max_paise', t.pay_max_paise,
                    'city', t.city, 'is_remote', t.is_remote, 'deadline_at', t.deadline_at, 'published_at', t.published_at,
                    'skills', coalesce((select jsonb_agg(x.name order by x.name)
                                        from (select s.name from public.job_skills js join public.skills s on s.id = js.skill_id
                                              where js.job_id = t.id and js.requirement = 'required' order by s.name limit 3) x), '[]'::jsonb))
                  order by (case when p_sort = 'highest_pay' then t.pay_top end) desc nulls last, t.published_at desc, t.id desc)
           from (select * from f
                 order by (case when p_sort = 'highest_pay' then pay_top end) desc nulls last, published_at desc, id desc
                 limit v_limit offset v_off) t), '[]'::jsonb)
    into v_total, v_items;

  return jsonb_build_object('total', v_total, 'items', v_items, 'has_more', v_off + v_limit < v_total);
end $$;

grant execute on function public.search_open_jobs(text, int[], int[], public.pay_type, bigint, bigint, text, boolean, public.job_type[], public.experience_level[], int, text, int, int) to authenticated;
