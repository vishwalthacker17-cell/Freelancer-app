-- Migration 13: company onboarding support. Additive.
-- Source: docs/DATA_MODEL.md sections 3.1, 5, 12; PRD company fields (blueprint 2.5, 3.2).
--
--  1. companies.social_links (optional official links, https only).
--  2. A verification is INVALIDATED when the company name or GSTIN changes, so a
--     company cannot keep a "verified" state after changing what was verified.
--  3. my_company(): the owner's own company + private details + verification
--     state + whether publishing is allowed (owner_id is not selectable by
--     clients, so owners need a server-side lookup).
--  4. save_company_details(): create-or-update of the required PRD fields in ONE
--     transaction (company + private contact data). GSTIN uniqueness and the
--     "no change while verification is pending" rule are enforced here.
-- No client can set role, owner or any verification field through these.

-- ---------------------------------------------------------------------------
-- 1. Social links (optional)
-- ---------------------------------------------------------------------------
create function public.https_urls_ok(p_urls text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(u ~ '^https://[^\s]+$' and char_length(u) <= 300), true) from unnest(p_urls) as u
$$;

alter table public.companies
  add column social_links text[] not null default '{}',
  add constraint companies_social_links_check
    check (cardinality(social_links) <= 5 and public.https_urls_ok(social_links));

grant select (social_links) on public.companies to authenticated;
grant insert (social_links) on public.companies to authenticated;
grant update (social_links) on public.companies to authenticated;

create or replace view public.company_public with (security_invoker = true) as
  select c.id, c.name, c.description, c.industry_id, c.website, c.logo_path, c.size_band, c.business_city,
         public.company_badge(c.id) as verification_badge,
         c.social_links
  from public.companies c;
grant select on public.company_public to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Changing what was verified invalidates the verification
-- ---------------------------------------------------------------------------
-- Not callable by clients (default privileges already revoke EXECUTE).
create function public.company_reset_verification(p_company uuid) returns void
language sql security definer set search_path = '' as $$
  update public.company_verifications
     set state = 'not_started', provider = null, provider_reference = null, is_demo = false,
         consent_id = null, result_meta = null, failure_code = null,
         format_checked_at = null, submitted_at = null, verified_at = null
   where company_id = p_company
     and state in ('format_checked', 'pending', 'verified', 'failed', 'needs_support', 'demo_verified')
$$;

create function public.companies_name_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.company_reset_verification(new.id);
  return null;
end $$;
create trigger companies_name_changed after update of name on public.companies
  for each row when (old.name is distinct from new.name)
  execute function public.companies_name_changed();

create function public.company_private_gstin_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.company_reset_verification(new.company_id);
  return null;
end $$;
create trigger company_private_gstin_changed after update of gstin on public.company_private
  for each row when (old.gstin is distinct from new.gstin)
  execute function public.company_private_gstin_changed();

-- ---------------------------------------------------------------------------
-- 3. my_company(): own data only (identity comes from auth.uid(), never a parameter)
-- ---------------------------------------------------------------------------
create function public.my_company() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'description', c.description, 'industry_id', c.industry_id,
    'website', c.website, 'social_links', to_jsonb(c.social_links), 'size_band', c.size_band,
    'business_city', c.business_city, 'logo_path', c.logo_path,
    'gstin', p.gstin, 'phone', p.phone, 'contact_email', p.contact_email, 'address_line', p.address_line,
    'verification', jsonb_build_object(
      'state', coalesce(v.state, 'not_started'), 'provider', v.provider, 'is_demo', coalesce(v.is_demo, false),
      'failure_code', v.failure_code, 'format_checked_at', v.format_checked_at,
      'submitted_at', v.submitted_at, 'verified_at', v.verified_at),
    'can_publish', public.company_can_publish(c.id))
  from public.companies c
  left join public.company_private p on p.company_id = c.id
  left join public.company_verifications v on v.company_id = c.id
  where c.owner_id = auth.uid() and public.auth_role() = 'company'
$$;

-- ---------------------------------------------------------------------------
-- 4. save_company_details(): required PRD fields, atomically
-- ---------------------------------------------------------------------------
create function public.save_company_details(
  p_name text, p_description text, p_business_city text,
  p_gstin text, p_phone text, p_contact_email text, p_address_line text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_company uuid;
  v_old     text;
  v_state   public.verification_state;
  v_gstin   text := upper(btrim(p_gstin));
begin
  if v_uid is null or public.auth_role() is distinct from 'company' then
    raise exception 'only_companies_can_register' using errcode = '42501';
  end if;

  select c.id into v_company from public.companies c where c.owner_id = v_uid;

  if v_company is null then
    insert into public.companies (owner_id, name, description, business_city)
    values (v_uid, btrim(p_name), btrim(p_description), btrim(p_business_city))
    returning id into v_company;
  else
    select p.gstin into v_old from public.company_private p where p.company_id = v_company;
    select v.state into v_state from public.company_verifications v where v.company_id = v_company;
    -- Name/GSTIN must not change while a verification request is in flight.
    if v_state = 'pending'
       and (v_gstin is distinct from v_old
            or btrim(p_name) is distinct from (select c.name from public.companies c where c.id = v_company)) then
      raise exception 'verification_in_progress' using errcode = '55006';
    end if;
    update public.companies
       set name = btrim(p_name), description = btrim(p_description), business_city = btrim(p_business_city)
     where id = v_company;
  end if;

  begin
    insert into public.company_private (company_id, gstin, phone, contact_email, address_line)
    values (v_company, v_gstin, btrim(p_phone), btrim(p_contact_email), btrim(p_address_line))
    on conflict (company_id) do update
      set gstin = excluded.gstin, phone = excluded.phone,
          contact_email = excluded.contact_email, address_line = excluded.address_line;
  exception when unique_violation then
    raise exception 'gstin_already_registered' using errcode = '23505';
  end;
  return v_company;
end $$;

grant execute on function public.my_company() to authenticated;
grant execute on function public.save_company_details(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.https_urls_ok(text[]) to authenticated;
revoke execute on function public.company_reset_verification(uuid) from public, anon, authenticated;
