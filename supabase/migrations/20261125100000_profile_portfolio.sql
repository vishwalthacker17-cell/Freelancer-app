-- Migration 14: freelancer professional profile, skills-by-sector, portfolio. Additive.
-- Source: docs/DATA_MODEL.md sections 3.2, 4; PRD profile/portfolio requirements.
--
--  1. freelancer_skill_sectors: the sectors/industries where each skill is used.
--  2. portfolio_items.outcome_confirmed / is_redacted: an outcome can only be stored
--     when the owner states they can substantiate it; a redacted flag labels
--     client-confidential work. (There is still NO "verified" column anywhere.)
--  3. Row caps (items, media, experience, sectors) so profiles stay small and queries bounded.
--  4. Owners may delete their OWN private portfolio objects (so deleting an item can
--     remove its files). Reads/uploads are unchanged.
--  5. reorder_profile_items(): atomic reorder of the caller's own entries.
--  6. public_freelancer_profile(): the ONLY server-built "public/professional" view.
--     It never contains email, phone, age, PAN/verification data or CV references.

-- ---------------------------------------------------------------------------
-- 1. Sectors per skill
-- ---------------------------------------------------------------------------
create table public.freelancer_skill_sectors (
  freelancer_id uuid     not null,
  skill_id      uuid     not null,
  industry_id   smallint not null references public.industries (id),
  primary key (freelancer_id, skill_id, industry_id),
  foreign key (freelancer_id, skill_id) references public.freelancer_skills (freelancer_id, skill_id) on delete cascade
);
alter table public.freelancer_skill_sectors enable row level security;

grant select, insert, delete on public.freelancer_skill_sectors to authenticated;
create policy freelancer_skill_sectors_select on public.freelancer_skill_sectors for select to authenticated
  using (freelancer_id = (select auth.uid()) or public.freelancer_visible_to_company(freelancer_id));
create policy freelancer_skill_sectors_insert_own on public.freelancer_skill_sectors for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy freelancer_skill_sectors_delete_own on public.freelancer_skill_sectors for delete to authenticated
  using (freelancer_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Portfolio honesty flags
-- ---------------------------------------------------------------------------
alter table public.portfolio_items
  add column outcome_confirmed boolean not null default false,
  add column is_redacted       boolean not null default false,
  add constraint portfolio_outcome_needs_confirmation check (outcome is null or outcome_confirmed);

grant insert (outcome_confirmed, is_redacted) on public.portfolio_items to authenticated;
grant update (outcome_confirmed, is_redacted) on public.portfolio_items to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Caps
-- ---------------------------------------------------------------------------
create function public.portfolio_items_caps() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.portfolio_items where freelancer_id = new.freelancer_id) >= 50 then
    raise exception 'profile_item_limit' using errcode = '23514';
  end if;
  return new;
end $$;
create function public.experience_entries_caps() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.experience_entries where freelancer_id = new.freelancer_id) >= 50 then
    raise exception 'profile_item_limit' using errcode = '23514';
  end if;
  return new;
end $$;
create function public.portfolio_media_caps() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.portfolio_media where item_id = new.item_id) >= 6 then
    raise exception 'profile_item_limit' using errcode = '23514';
  end if;
  return new;
end $$;
create function public.freelancer_skill_sectors_caps() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.freelancer_skill_sectors where freelancer_id = new.freelancer_id and skill_id = new.skill_id) >= 5 then
    raise exception 'profile_item_limit' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger portfolio_items_caps before insert on public.portfolio_items
  for each row execute function public.portfolio_items_caps();
create trigger experience_entries_caps before insert on public.experience_entries
  for each row execute function public.experience_entries_caps();
create trigger portfolio_media_caps before insert on public.portfolio_media
  for each row execute function public.portfolio_media_caps();
create trigger freelancer_skill_sectors_caps before insert on public.freelancer_skill_sectors
  for each row execute function public.freelancer_skill_sectors_caps();
-- ---------------------------------------------------------------------------
-- 4. Owners can remove their own private portfolio objects
-- ---------------------------------------------------------------------------
create policy portfolio_private_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio-private'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- 5. Atomic reorder of the caller's own entries
-- ---------------------------------------------------------------------------
create function public.reorder_profile_items(p_kind text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_n   int;
begin
  if v_uid is null or public.auth_role() is distinct from 'freelancer' then
    raise exception 'only_freelancers_can_edit_profile' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 100
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) as x) then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  if p_kind = 'portfolio' then
    select count(*) into v_n from public.portfolio_items where id = any (p_ids) and freelancer_id = v_uid;
    if v_n <> cardinality(p_ids) then raise exception 'invalid_items' using errcode = '22023'; end if;
    update public.portfolio_items i set sort_order = o.ord::smallint
      from unnest(p_ids) with ordinality as o (id, ord) where i.id = o.id;
  elsif p_kind = 'experience' then
    select count(*) into v_n from public.experience_entries where id = any (p_ids) and freelancer_id = v_uid;
    if v_n <> cardinality(p_ids) then raise exception 'invalid_items' using errcode = '22023'; end if;
    update public.experience_entries e set sort_order = o.ord::smallint
      from unnest(p_ids) with ordinality as o (id, ord) where e.id = o.id;
  else
    raise exception 'invalid_items' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. The public/professional profile (what a company may see)
-- ---------------------------------------------------------------------------
-- Visible to: the owner (as a PREVIEW of what companies see) and companies when
-- the profile is visible to them. Anyone else gets NULL. Items appear only when
-- their own visibility allows it and they are not archived. Contains no email,
-- phone, age, PAN/verification state, CV reference or storage path that the
-- caller cannot already read (`ref` is returned only when Storage would allow
-- the read). Everything inside is freelancer supplied and NOT verified.
create function public.public_freelancer_profile(p_freelancer uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_self boolean;
  v_fp   public.freelancer_profiles;
  v_name text;
begin
  v_self := v_uid is not null and v_uid = p_freelancer;
  if not (v_self or public.freelancer_visible_to_company(p_freelancer)) then
    return null;
  end if;
  select * into v_fp from public.freelancer_profiles fp where fp.freelancer_id = p_freelancer;
  if not found then return null; end if;
  select p.display_name into v_name from public.profiles p where p.id = p_freelancer;

  return jsonb_build_object(
    'id', p_freelancer,
    'preview', v_self,
    'visible_to_companies', v_fp.profile_visibility in ('logged_in', 'public'),
    'source_label', 'Freelancer supplied',
    'display_name', v_name,
    'headline', v_fp.headline,
    'summary', v_fp.summary,
    'city', v_fp.city,
    'employment_status', v_fp.employment_status,
    'experience_summary', v_fp.experience_summary,
    'availability_note', v_fp.availability_note,
    'skills', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', s.name, 'level', fs.level, 'years', fs.years,
               'sectors', (select coalesce(jsonb_agg(ind.name order by ind.name), '[]'::jsonb)
                           from public.freelancer_skill_sectors ss
                           join public.industries ind on ind.id = ss.industry_id
                           where ss.freelancer_id = fs.freelancer_id and ss.skill_id = fs.skill_id))
             order by s.name), '[]'::jsonb)
      from public.freelancer_skills fs
      join public.skills s on s.id = fs.skill_id
      where fs.freelancer_id = p_freelancer and s.status = 'active'),
    'experience', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'title', e.title, 'organisation_label', e.organisation_label,
               'start_date', e.start_date, 'end_date', e.end_date, 'is_current', e.is_current,
               'description', e.description, 'responsibilities', e.responsibilities, 'outcomes', e.outcomes)
             order by e.sort_order, e.start_date desc), '[]'::jsonb)
      from public.experience_entries e
      where e.freelancer_id = p_freelancer and e.archived_at is null and e.visibility in ('logged_in', 'public')),
    'portfolio', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', i.id, 'title', i.title, 'summary', i.summary, 'problem_brief', i.problem_brief,
               'contribution_role', i.contribution_role, 'deliverables_text', i.deliverables_text,
               'tools', to_jsonb(i.tools), 'period_start', i.period_start, 'period_end', i.period_end,
               'outcome', case when i.outcome_confirmed then i.outcome end,
               'public_url', i.public_url, 'is_redacted', i.is_redacted,
               'skills', (select coalesce(jsonb_agg(sk.name order by sk.name), '[]'::jsonb)
                          from public.portfolio_item_skills pis join public.skills sk on sk.id = pis.skill_id
                          where pis.item_id = i.id and sk.status = 'active'),
               'media', (select coalesce(jsonb_agg(jsonb_build_object(
                                'id', m.id, 'kind', m.kind, 'mime_type', m.mime_type,
                                'ref', case when v_self or public.company_can_read_portfolio_path(m.storage_path)
                                            then m.storage_path end)
                              order by m.created_at), '[]'::jsonb)
                         from public.portfolio_media m where m.item_id = i.id))
             order by i.sort_order, i.created_at desc), '[]'::jsonb)
      from public.portfolio_items i
      where i.freelancer_id = p_freelancer and i.archived_at is null and i.visibility in ('logged_in', 'public'))
  );
end $$;

grant execute on function public.reorder_profile_items(text, uuid[]) to authenticated;
grant execute on function public.public_freelancer_profile(uuid) to authenticated;
