-- Migration 25: explainable, deterministic job-to-freelancer matching.
--
-- No score, no percentage, no model, no external call. For one job and one freelancer the database returns FACTS about
-- how the job lines up with what the freelancer actually entered; the app turns those facts into plain sentences.
--
-- Data used (all supplied by the freelancer, or public job fields):
--   required and preferred skills (job_skills vs freelancer_skills, kept separate), industry and role (job vs the freelancer's
--   Interested fields), experience level (job level vs years computed from the freelancer's own experience entries), location
--   (job remote / city vs the freelancer's profile city or saved city / remote-only filter), pay (job pay type and amount vs the
--   pay type and minimum in the freelancer's saved filters, only when the pay type is the same), recency and deadline (ordering).
-- Never used: PAN, GSTIN, age, legal name, phone, e-mail, CV contents, verification state, employment status, or anything about
-- who the person is. Missing data is never counted against a job: it is reported as "not enough information" instead.
--
-- Ordering of recommendations (documented, stable, no hidden weights), first difference wins:
--   1. required skills found: all, then some, then none
--   2. industry/role: your selected role, then your industry, then anything else
--   3. more preferred skills found first
--   4. fewer conflicts first (location, experience below the job's range, pay below your minimum)
--   5. newest published first, then earliest deadline, then job id (so equal jobs never swap places between requests)
-- Recommendations never replace search and never remove a job from search; the freelancer can dismiss one, turn the feature
-- off, or stop matching from using saved filters.

-- ---------------------------------------------------------------------------
-- 1. Preferences and dismissals
-- ---------------------------------------------------------------------------
alter table public.user_preferences add column matching_prefs jsonb not null default '{}'::jsonb
  check (jsonb_typeof(matching_prefs) = 'object' and octet_length(matching_prefs::text) < 500);

create function public.user_preferences_matching_valid() returns trigger
language plpgsql set search_path = '' as $$
declare k text;
begin
  for k in select jsonb_object_keys(new.matching_prefs) loop
    if k not in ('enabled', 'use_saved_filters') or jsonb_typeof(new.matching_prefs -> k) <> 'boolean' then
      raise exception 'invalid_matching_preference' using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;
create trigger user_preferences_matching_valid before insert or update of matching_prefs on public.user_preferences
  for each row execute function public.user_preferences_matching_valid();

create table public.job_recommendation_dismissals (
  freelancer_id uuid not null references public.profiles (id) on delete cascade,
  job_id        uuid not null references public.jobs (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (freelancer_id, job_id)
);
alter table public.job_recommendation_dismissals enable row level security;
grant select on public.job_recommendation_dismissals to authenticated;
create policy job_recommendation_dismissals_select on public.job_recommendation_dismissals for select to authenticated
  using (freelancer_id = (select auth.uid()));

create function public.get_matching_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer' then raise exception 'not_found' using errcode = 'P0002'; end if;
  select up.matching_prefs into v from public.user_preferences up where up.user_id = auth.uid();
  return jsonb_build_object('enabled', coalesce((v ->> 'enabled')::boolean, true), 'use_saved_filters', coalesce((v ->> 'use_saved_filters')::boolean, true));
end $$;

create function public.set_matching_preference(p_key text, p_value boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer' then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_key not in ('enabled', 'use_saved_filters') or p_value is null then raise exception 'invalid_matching_preference' using errcode = '22023'; end if;
  insert into public.user_preferences (user_id, matching_prefs) values (auth.uid(), jsonb_build_object(p_key, p_value))
  on conflict (user_id) do update set matching_prefs = public.user_preferences.matching_prefs || jsonb_build_object(p_key, p_value);
end $$;

create function public.dismiss_job_recommendation(p_job_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer' then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.jobs j where j.id = p_job_id and j.state = 'open') then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.job_recommendation_dismissals (freelancer_id, job_id) values (auth.uid(), p_job_id) on conflict do nothing;
end $$;

-- p_job_id null restores every dismissed recommendation
create function public.restore_job_recommendations(p_job_id uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if auth.uid() is null or public.auth_role() is distinct from 'freelancer' then raise exception 'not_found' using errcode = 'P0002'; end if;
  delete from public.job_recommendation_dismissals where freelancer_id = auth.uid() and (p_job_id is null or job_id = p_job_id);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Facts
-- ---------------------------------------------------------------------------
-- Years of experience from the freelancer's own (non-archived) experience entries; overlapping periods are counted once.
-- null when there are no entries (never a guess).
create function public.matching_experience_years(p_freelancer uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  with e as (select start_date as s, coalesce(end_date, current_date) as e from public.experience_entries where freelancer_id = p_freelancer and archived_at is null),
       o as (select s, e, max(e) over (order by s, e rows between unbounded preceding and 1 preceding) as prev_end from e),
       g as (select s, e, sum(case when prev_end is null or s > prev_end then 1 else 0 end) over (order by s, e) as grp from o),
       m as (select min(s) as s, max(e) as e from g group by grp)
  select case when exists (select 1 from e) then round(coalesce(sum(e - s), 0) / 365.25, 1) end from m
$$;
revoke execute on function public.matching_experience_years(uuid) from public, anon, authenticated;

create function public.compute_job_match(p_freelancer uuid, p_job uuid, p_prefs jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  j        public.jobs%rowtype;
  fp       public.freelancer_profiles%rowtype;
  v_rt int; v_rf int; v_pt int; v_pf int;
  v_rfn jsonb; v_rmn jsonb; v_pfn jsonb; v_pmn jsonb;
  v_has_interests boolean;
  v_role text;
  v_years numeric; v_exp text;
  v_remote_only boolean := coalesce(p_prefs ->> 'remoteOnly', 'false') = 'true';
  v_pref_city text := nullif(btrim(coalesce(p_prefs ->> 'city', '')), '');
  v_loc text; v_loc_src text;
  v_pay_type text := nullif(p_prefs ->> 'payType', '');
  v_pay_min bigint := case when coalesce(p_prefs ->> 'payMin', '') ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then ((p_prefs ->> 'payMin')::numeric * 100)::bigint end;
  v_pay text;
  v_conflicts int;
begin
  select * into j from public.jobs where id = p_job;
  select * into fp from public.freelancer_profiles where freelancer_id = p_freelancer;

  select count(*) filter (where js.requirement = 'required'),
         count(*) filter (where js.requirement = 'required' and fs.skill_id is not null),
         count(*) filter (where js.requirement = 'preferred'),
         count(*) filter (where js.requirement = 'preferred' and fs.skill_id is not null),
         coalesce(jsonb_agg(s.name order by s.name) filter (where js.requirement = 'required' and fs.skill_id is not null), '[]'::jsonb),
         coalesce(jsonb_agg(s.name order by s.name) filter (where js.requirement = 'required' and fs.skill_id is null), '[]'::jsonb),
         coalesce(jsonb_agg(s.name order by s.name) filter (where js.requirement = 'preferred' and fs.skill_id is not null), '[]'::jsonb),
         coalesce(jsonb_agg(s.name order by s.name) filter (where js.requirement = 'preferred' and fs.skill_id is null), '[]'::jsonb)
    into v_rt, v_rf, v_pt, v_pf, v_rfn, v_rmn, v_pfn, v_pmn
    from public.job_skills js join public.skills s on s.id = js.skill_id
    left join public.freelancer_skills fs on fs.skill_id = js.skill_id and fs.freelancer_id = p_freelancer
   where js.job_id = p_job;

  select exists (select 1 from public.freelancer_interests where freelancer_id = p_freelancer) into v_has_interests;
  v_role := case when not v_has_interests then 'unknown'
                 when exists (select 1 from public.freelancer_interests i where i.freelancer_id = p_freelancer and i.role_id = j.role_id) then 'role'
                 when exists (select 1 from public.freelancer_interests i where i.freelancer_id = p_freelancer and i.industry_id = j.industry_id) then 'industry'
                 else 'none' end;

  v_years := public.matching_experience_years(p_freelancer);
  v_exp := case when v_years is null or j.experience_level is null then 'unknown'
                when j.experience_level = 'fresher' then case when v_years < 1 then 'match' else 'above' end
                when j.experience_level = 'years_1_3' then case when v_years < 1 then 'below' when v_years <= 3 then 'match' else 'above' end
                else case when v_years >= 3 then 'match' else 'below' end end;

  if j.is_remote then v_loc := 'remote_ok'; v_loc_src := null;
  elsif v_remote_only then v_loc := 'remote_only_conflict'; v_loc_src := 'saved_filter';
  elsif j.city is null then v_loc := 'unknown'; v_loc_src := null;
  elsif v_pref_city is not null then v_loc := case when lower(j.city) like '%' || lower(v_pref_city) || '%' then 'same_city' else 'different_city' end; v_loc_src := 'saved_filter';
  else v_loc := case when lower(btrim(j.city)) = lower(btrim(fp.city)) then 'same_city' else 'different_city' end; v_loc_src := 'profile_city';
  end if;

  v_pay := case when v_pay_type is null then 'no_preference'
                when j.pay_type::text <> v_pay_type then 'not_comparable'
                when v_pay_min is null then 'type_matches'
                when coalesce(j.pay_max_paise, j.pay_min_paise) >= v_pay_min then 'meets'
                else 'below' end;

  v_conflicts := (v_loc in ('different_city', 'remote_only_conflict'))::int + (v_exp = 'below')::int + (v_pay = 'below')::int;

  return jsonb_build_object(
    'job_id', p_job,
    'skills', jsonb_build_object('required_total', v_rt, 'required_found', v_rf, 'required_found_names', v_rfn, 'required_missing_names', v_rmn,
                                 'preferred_total', v_pt, 'preferred_found', v_pf, 'preferred_found_names', v_pfn, 'preferred_missing_names', v_pmn),
    'role', jsonb_build_object('status', v_role),
    'experience', jsonb_build_object('job_level', j.experience_level, 'years', v_years, 'status', v_exp),
    'location', jsonb_build_object('status', v_loc, 'job_city', j.city, 'job_remote', j.is_remote, 'profile_city', fp.city, 'source', v_loc_src,
                                  'prefers_remote', v_remote_only, 'compared_city', coalesce(v_pref_city, fp.city)),
    'pay', jsonb_build_object('status', v_pay, 'job_pay_type', j.pay_type, 'preferred_pay_type', v_pay_type),
    'timing', jsonb_build_object('published_at', j.published_at, 'deadline_at', j.deadline_at,
                                 'days_until_deadline', greatest(0, ceil(extract(epoch from (j.deadline_at - now())) / 86400))::int),
    'conflicts', v_conflicts,
    'candidate', (v_rf > 0 or v_role in ('role', 'industry') or v_pf > 0),
    'order', jsonb_build_object('required_tier', case when v_rt > 0 and v_rf = v_rt then 0 when v_rf > 0 then 1 else 2 end,
                                'role_tier', case v_role when 'role' then 0 when 'industry' then 1 else 2 end,
                                'preferred_found', v_pf, 'conflicts', v_conflicts));
end $$;
revoke execute on function public.compute_job_match(uuid, uuid, jsonb) from public, anon, authenticated;

create function public.matching_profile_status(p_freelancer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'has_skills', s.v, 'has_interests', i.v, 'has_experience', e.v,
    'enough', s.v or i.v,
    'missing', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array[case when not s.v then 'skills' end, case when not i.v then 'interests' end, case when not e.v then 'experience' end]) x where x is not null))
  from (select exists (select 1 from public.freelancer_skills where freelancer_id = p_freelancer) as v) s,
       (select exists (select 1 from public.freelancer_interests where freelancer_id = p_freelancer) as v) i,
       (select exists (select 1 from public.experience_entries where freelancer_id = p_freelancer and archived_at is null) as v) e
$$;
revoke execute on function public.matching_profile_status(uuid) from public, anon, authenticated;

create function public.matching_saved_filters(p_freelancer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when coalesce((up.matching_prefs ->> 'use_saved_filters')::boolean, true) then up.job_filters end
  from public.user_preferences up where up.user_id = p_freelancer
$$;
revoke execute on function public.matching_saved_filters(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Reading
-- ---------------------------------------------------------------------------
-- The match facts for ONE job the caller can see (open, or one they applied to).
create function public.get_job_match(p_job_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.jobs j where j.id = p_job_id
                 and ((j.state = 'open' and j.deadline_at > now()) or exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = v_uid))) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('match', public.compute_job_match(v_uid, p_job_id, public.matching_saved_filters(v_uid)),
                            'profile', public.matching_profile_status(v_uid));
end $$;

-- Recommendations: open, unexpired jobs the caller has not applied to or dismissed, that share at least one skill, role or
-- industry with their profile, in the documented order. Paginated; never a substitute for search.
create function public.list_recommended_jobs(p_limit int default 10, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 10), 1), 25);
  v_off int := least(greatest(coalesce(p_offset, 0), 0), 500);
  v_prefs jsonb; v_profile jsonb; v_enabled boolean; v_total int; v_items jsonb;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then raise exception 'not_found' using errcode = 'P0002'; end if;
  v_enabled := coalesce((select (up.matching_prefs ->> 'enabled')::boolean from public.user_preferences up where up.user_id = v_uid), true);
  v_profile := public.matching_profile_status(v_uid);
  if not v_enabled or not (v_profile ->> 'enough')::boolean then
    return jsonb_build_object('enabled', v_enabled, 'profile', v_profile, 'total', 0, 'has_more', false, 'items', '[]'::jsonb,
      'dismissed_count', (select count(*) from public.job_recommendation_dismissals where freelancer_id = v_uid));
  end if;
  v_prefs := public.matching_saved_filters(v_uid);

  with cand as (
    select j.id, j.company_id, c.name as company_name, public.company_badge(j.company_id) as company_badge, j.title, j.industry_id, j.role_id,
           j.experience_level, j.job_type, j.pay_type, j.pay_structure, j.pay_min_paise, j.pay_max_paise, j.city, j.is_remote, j.deadline_at, j.published_at, m.m
    from public.jobs j join public.companies c on c.id = j.company_id
    cross join lateral (select public.compute_job_match(v_uid, j.id, v_prefs) as m) m
    where j.state = 'open' and j.deadline_at > now()
      and not exists (select 1 from public.applications a where a.job_id = j.id and a.freelancer_id = v_uid)
      and not exists (select 1 from public.job_recommendation_dismissals d where d.job_id = j.id and d.freelancer_id = v_uid)
      and (m.m ->> 'candidate')::boolean
  ), ranked as (
    select cand.*, row_number() over (order by (m #>> '{order,required_tier}')::int, (m #>> '{order,role_tier}')::int, -(m #>> '{order,preferred_found}')::int,
                                               (m #>> '{order,conflicts}')::int, published_at desc, deadline_at asc, id asc) as rn
    from cand
  )
  select (select count(*) from ranked),
         coalesce((select jsonb_agg(jsonb_build_object(
           'id', r.id, 'company_id', r.company_id, 'company_name', r.company_name, 'company_badge', r.company_badge, 'title', r.title,
           'industry_id', r.industry_id, 'role_id', r.role_id, 'experience_level', r.experience_level, 'job_type', r.job_type, 'pay_type', r.pay_type,
           'pay_structure', r.pay_structure, 'pay_min_paise', r.pay_min_paise, 'pay_max_paise', r.pay_max_paise, 'city', r.city, 'is_remote', r.is_remote,
           'deadline_at', r.deadline_at, 'published_at', r.published_at, 'match', r.m) order by r.rn)
           from ranked r where r.rn > v_off and r.rn <= v_off + v_limit), '[]'::jsonb)
    into v_total, v_items;

  return jsonb_build_object('enabled', true, 'profile', v_profile, 'total', v_total, 'has_more', v_off + v_limit < v_total, 'items', v_items,
    'dismissed_count', (select count(*) from public.job_recommendation_dismissals where freelancer_id = v_uid));
end $$;

grant execute on function public.get_matching_preferences(), public.set_matching_preference(text, boolean), public.dismiss_job_recommendation(uuid),
  public.restore_job_recommendations(uuid), public.get_job_match(uuid), public.list_recommended_jobs(int, int) to authenticated;
