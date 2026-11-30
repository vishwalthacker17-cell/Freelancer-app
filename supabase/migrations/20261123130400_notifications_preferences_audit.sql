-- Migration 05: notifications, user preferences, audit events.
-- Source: docs/DATA_MODEL.md section 3.7, 10.

-- Recipients are chosen by server code; clients may only mark their own as read.
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  type         public.notification_type not null,
  title        text not null check (char_length(title) between 1 and 120),
  body         text not null check (char_length(body) <= 200), -- never PAN/CV/phone/file names
  route        text check (route is null or route ~ '^/[A-Za-z0-9/_-]*$'),
  entity_type  text check (char_length(entity_type) <= 40),
  entity_id    uuid,
  dedupe_key   text not null check (char_length(dedupe_key) <= 160),
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  unique (recipient_id, dedupe_key) -- retried events do not create duplicates
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_id) where read_at is null;
alter table public.notifications enable row level security;

-- Only read_at may change (and only by the recipient, via column grant + RLS).
create function public.notifications_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.id, new.recipient_id, new.type, new.title, new.body, new.route, new.entity_type, new.entity_id,
      new.dedupe_key, new.created_at)
     is distinct from
     (old.id, old.recipient_id, old.type, old.title, old.body, old.route, old.entity_type, old.entity_id,
      old.dedupe_key, old.created_at) then
    raise exception 'notification content is immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger notifications_guard before update on public.notifications
  for each row execute function public.notifications_guard();

create table public.user_preferences (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  job_filters        jsonb not null default '{}'::jsonb
                     check (jsonb_typeof(job_filters) = 'object' and octet_length(job_filters::text) < 8000),
  notification_prefs jsonb not null default '{}'::jsonb
                     check (jsonb_typeof(notification_prefs) = 'object' and octet_length(notification_prefs::text) < 4000),
  updated_at         timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
create trigger user_preferences_set_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- No precise location may ever be persisted in saved filters.
create function public.user_preferences_no_coordinates() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_blocked text[] := array['lat', 'lng', 'lon', 'latitude', 'longitude', 'coords', 'coordinates', 'location'];
begin
  if new.job_filters ?| v_blocked then
    raise exception 'precise location cannot be stored in preferences' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger user_preferences_no_coordinates before insert or update on public.user_preferences
  for each row execute function public.user_preferences_no_coordinates();

-- Audit trail for privileged actions. `meta` must never carry PAN/GSTIN/phone/email/paths.
create table public.audit_events (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid,
  action      text not null check (char_length(action) between 1 and 80),
  entity_type text check (char_length(entity_type) <= 40),
  entity_id   uuid,
  meta        jsonb not null default '{}'::jsonb check (octet_length(meta::text) < 2000),
  created_at  timestamptz not null default now()
);
create index audit_events_idx on public.audit_events (entity_type, entity_id, created_at desc);
alter table public.audit_events enable row level security;
create trigger audit_events_append_only before update or delete on public.audit_events
  for each row execute function public.reject_modification();
