-- =============================================================================
-- Torim — Supabase schema (initial migration)
--
-- Service providers manage clients & services and charge a cancellation fee
-- through their OWN Tranzila terminal.
--
-- Security model (summary):
--   * RLS on every table. anon gets nothing except get_invite_preview().
--   * Secrets are protected by COLUMN-LEVEL privileges, not only RLS:
--       providers.tranzila_pw_encrypted, provider_clients.tranzila_token
--     are never granted to `authenticated`; only service_role (server-side API
--     routes) can read/write them. Safe derived booleans are exposed instead:
--       providers.has_tranzila_password, provider_clients.has_payment_method
--     => Frontend queries MUST list columns explicitly (no `select=*`).
--   * Every money-related state change (token saved, terms accepted, fee
--     charged) is done by service_role only.
--   * Helper functions used inside policies live in the non-exposed `private`
--     schema so they cannot be called through the REST API.
--
-- Run order: execute this whole file on a Supabase project (SQL editor or
-- `supabase db push`). It is safe to re-run: types/tables/indexes use
-- IF NOT EXISTS, functions use CREATE OR REPLACE, policies/triggers are
-- dropped and recreated, and new columns are added with ADD COLUMN IF NOT
-- EXISTS. It is not a general migration tool (changed CHECK constraints on
-- existing tables are not retrofitted).
-- =============================================================================

create extension if not exists btree_gist with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------
do $$ begin create type public.user_role as enum ('provider', 'client'); exception when duplicate_object then null; end $$;

do $$ begin create type public.provider_client_status as enum ('invited', 'active', 'blocked'); exception when duplicate_object then null; end $$;

-- 'charge_pending' : row is locked while a Tranzila charge is in flight
--                    (prevents double charging). If it stays here, reconcile
--                    manually against the Tranzila portal.
-- 'charge_failed'  : appointment is cancelled but the fee was NOT collected
--                    (declined card / no token). Provider may retry or waive.
do $$ begin create type public.booking_status as enum (
  'scheduled', 'completed', 'cancelled_free', 'cancelled_charged',
  'charge_pending', 'charge_failed'
); exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  email       text,
  phone       text,
  role        public.user_role not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.providers (
  id                        uuid primary key references public.profiles (id) on delete cascade,
  business_name             text not null default '' check (length(business_name) <= 200),
  default_cancellation_pct  numeric(5,2) not null default 5.0
                            check (default_cancellation_pct >= 0 and default_cancellation_pct <= 100),
  -- Upper bound for a single cancellation fee in ILS (NULL = no cap).
  -- Default 100 mirrors the "5% or 100 ILS, the lower" consumer-protection rule.
  cancellation_fee_cap      numeric(10,2) default 100
                            check (cancellation_fee_cap is null or cancellation_fee_cap >= 0),
  free_cancel_hours         int not null default 24 check (free_cancel_hours >= 0 and free_cancel_hours <= 8760),
  tranzila_supplier         text,
  -- AES-256-GCM ciphertext produced by the server (key lives only in server env).
  -- NEVER granted to `authenticated`.
  tranzila_pw_encrypted     text,
  has_tranzila_password     boolean generated always as (tranzila_pw_encrypted is not null) stored,
  created_at                timestamptz not null default now()
);

create table if not exists public.clients (
  id          uuid primary key references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists public.services (
  id                uuid primary key default gen_random_uuid(),
  provider_id       uuid not null references public.providers (id) on delete cascade,
  title             text not null check (length(btrim(title)) > 0 and length(title) <= 200),
  price             numeric(10,2) not null check (price >= 0),
  duration_minutes  int not null check (duration_minutes > 0 and duration_minutes <= 24 * 60),
  is_active         boolean not null default true,
  created_at        timestamptz not null default now()
);

create table if not exists public.provider_clients (
  id                  uuid primary key default gen_random_uuid(),
  provider_id         uuid not null references public.providers (id) on delete cascade,
  client_id           uuid references public.clients (id) on delete cascade,
  status              public.provider_client_status not null default 'invited',
  -- Single-use: cleared once the invite is accepted. 256 bits of randomness.
  invite_token        text unique
                      default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- Contact details the provider typed when inviting (used for email/phone auto-match).
  invited_name        text,
  invited_email       text,
  invited_phone       text,
  -- Future-ready per-client visibility control.
  hidden_service_ids  uuid[] not null default '{}',
  -- Tranzila TranzilaTK — bound to THIS provider's terminal. NEVER granted to `authenticated`.
  tranzila_token      text,
  card_expiry         text check (card_expiry ~ '^(0[1-9]|1[0-2])[0-9]{2}$'),  -- MMYY
  card_last4          text check (card_last4 ~ '^[0-9]{4}$'),
  has_payment_method  boolean generated always as (tranzila_token is not null) stored,
  terms_accepted_at   timestamptz,
  terms_accepted_ip   text,
  -- Snapshot of the cancellation policy the client accepted. If the provider
  -- changes the policy, these no longer match and re-acceptance is required.
  terms_pct_snapshot        numeric(5,2),
  terms_cap_snapshot        numeric(10,2),
  terms_free_hours_snapshot int,
  -- One-time tokenization nonce (SHA-256 hash only; service_role only).
  token_setup_nonce_hash    text,
  token_setup_expires_at    timestamptz,
  created_at          timestamptz not null default now(),

  -- 'invited' rows have no client yet; active/blocked rows always do.
  constraint provider_clients_status_client_ck
    check ((status = 'invited') = (client_id is null)),
  constraint provider_clients_invite_contact_ck
    check (client_id is not null or invite_token is not null
           or invited_email is not null or invited_phone is not null)
);

create table if not exists public.bookings (
  id                              uuid primary key default gen_random_uuid(),
  provider_id                     uuid not null references public.providers (id) on delete restrict,
  client_id                       uuid not null references public.clients (id) on delete restrict,
  service_id                      uuid not null references public.services (id) on delete restrict,
  scheduled_at                    timestamptz not null,
  ends_at                         timestamptz not null,   -- set by trigger from duration snapshot
  status                          public.booking_status not null default 'scheduled',
  -- Snapshots locked at creation by trigger (client input is ignored).
  service_title_snapshot          text not null,
  service_price_snapshot          numeric(10,2) not null,
  cancellation_fee_pct_snapshot   numeric(5,2) not null,
  cancellation_fee_cap_snapshot   numeric(10,2),
  free_cancel_hours_snapshot      int not null,
  duration_minutes_snapshot       int not null,
  charged_amount                  numeric(10,2) not null default 0,
  tranzila_confirmation_code      text,
  tranzila_response_code          text,
  cancelled_at                    timestamptz,
  created_at                      timestamptz not null default now(),

  -- A provider can't have two live appointments that overlap.
  constraint bookings_no_overlap exclude using gist (
    provider_id with =,
    tstzrange(scheduled_at, ends_at, '[)') with &&
  ) where (status in ('scheduled', 'charge_pending'))
);

-- Columns added after the first release (for re-running on an existing DB).
alter table public.provider_clients add column if not exists terms_pct_snapshot numeric(5,2);
alter table public.provider_clients add column if not exists terms_cap_snapshot numeric(10,2);
alter table public.provider_clients add column if not exists terms_free_hours_snapshot int;
alter table public.provider_clients add column if not exists token_setup_nonce_hash text;
alter table public.provider_clients add column if not exists token_setup_expires_at timestamptz;

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------
create index if not exists services_provider_idx            on public.services (provider_id);
create index if not exists provider_clients_provider_idx    on public.provider_clients (provider_id, status);
create index if not exists provider_clients_client_idx      on public.provider_clients (client_id, status);
create index if not exists provider_clients_email_idx       on public.provider_clients (lower(invited_email)) where client_id is null;
create index if not exists provider_clients_phone_idx       on public.provider_clients (invited_phone)        where client_id is null;
create unique index if not exists provider_clients_pair_uq  on public.provider_clients (provider_id, client_id) where client_id is not null;
create index if not exists bookings_provider_time_idx       on public.bookings (provider_id, scheduled_at);
create index if not exists bookings_client_time_idx         on public.bookings (client_id, scheduled_at);
create index if not exists bookings_service_idx             on public.bookings (service_id);

-- -----------------------------------------------------------------------------
-- Private helpers (SECURITY DEFINER, used by RLS policies; not exposed via API)
-- -----------------------------------------------------------------------------
-- True for service_role / postgres (server-side), false for end users.
create or replace function private.is_privileged()
returns boolean language sql stable set search_path = '' as $$
  select current_user not in ('authenticated', 'anon');
$$;

create or replace function private.current_role()
returns public.user_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function private.has_active_link(p_provider uuid, p_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.provider_clients
    where provider_id = p_provider and client_id = p_client and status = 'active'
  );
$$;

-- Provider has (or had) this user as a client — active or blocked.
create or replace function private.is_client_of(p_client uuid, p_provider uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.provider_clients
    where provider_id = p_provider and client_id = p_client
  );
$$;

-- Service is active, its provider has an active link with the client,
-- and it is not hidden for that client.
create or replace function private.client_can_see_service(p_service uuid, p_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.services s
    join public.provider_clients pc
      on pc.provider_id = s.provider_id and pc.client_id = p_client and pc.status = 'active'
    where s.id = p_service
      and s.is_active
      and not (s.id = any (pc.hidden_service_ids))
  );
$$;

-- Canonical Israeli phone form: digits only, +9725x -> 05x. Used both when a
-- provider types an invite phone and when matching a verified auth phone.
create or replace function private.normalize_phone(p_phone text)
returns text language sql immutable set search_path = '' as $$
  select nullif(
    case when d like '972%' and length(d) >= 11 then '0' || substr(d, 4) else d end, '')
  from (select regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as d) t;
$$;

-- Client may book only with a saved card and acceptance of the provider's
-- CURRENT cancellation policy. SECURITY DEFINER: reads the token column,
-- which end users have no grant on.
create or replace function private.client_booking_ready(p_provider uuid, p_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.provider_clients pc
    join public.providers pr on pr.id = pc.provider_id
    where pc.provider_id = p_provider and pc.client_id = p_client and pc.status = 'active'
      and pc.tranzila_token is not null
      and pc.terms_accepted_at is not null
      and pc.terms_pct_snapshot = pr.default_cancellation_pct
      and pc.terms_cap_snapshot is not distinct from pr.cancellation_fee_cap
      and pc.terms_free_hours_snapshot = pr.free_cancel_hours
  );
$$;

create or replace function private.calc_cancellation_fee(p_price numeric, p_pct numeric, p_cap numeric)
returns numeric language sql immutable set search_path = '' as $$
  select round(least(p_price * p_pct / 100.0, coalesce(p_cap, 'infinity'::numeric)), 2);
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------

-- New auth user -> profile + providers/clients row. Role comes from
-- signUp({ options: { data: { role, full_name, phone } } }).
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role;
  v_name text := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), ''), 200);
begin
  v_role := case new.raw_user_meta_data ->> 'role'
              when 'provider' then 'provider'::public.user_role
              else 'client'::public.user_role
            end;

  insert into public.profiles (id, full_name, email, phone, role)
  values (new.id, v_name, new.email,
          left(coalesce(new.phone, nullif(btrim(new.raw_user_meta_data ->> 'phone'), '')), 32),
          v_role);

  if v_role = 'provider' then
    insert into public.providers (id, business_name) values (new.id, v_name);
  else
    insert into public.clients (id) values (new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Keep profiles.email in sync when the user changes (and confirms) their email.
create or replace function private.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- provider_clients: normalise invite contact data, and validate hidden services
-- and status transitions made by end users.
create or replace function private.provider_clients_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.invited_email := nullif(lower(btrim(new.invited_email)), '');
  new.invited_phone := private.normalize_phone(new.invited_phone);

  -- Validate only newly added ids (deleted services may linger harmlessly).
  if exists (
    select 1 from unnest(new.hidden_service_ids) as h(id)
    where not (h.id = any (case when tg_op = 'UPDATE' then old.hidden_service_ids else '{}'::uuid[] end))
      and not exists (select 1 from public.services s where s.id = h.id and s.provider_id = new.provider_id)
  ) then
    raise exception 'שירות מוסתר אינו שייך לנותן השירות' using errcode = '23514';
  end if;

  if private.is_privileged() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Providers can only create pending invites; the client links itself.
    new.status := 'invited';
    new.client_id := null;
    return new;
  end if;

  -- UPDATE by provider (column grants already stop changes to ids/tokens/card data)
  if new.status is distinct from old.status then
    if not ((old.status = 'active'  and new.status = 'blocked') or
            (old.status = 'blocked' and new.status = 'active')) then
      raise exception 'שינוי סטטוס לא חוקי' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists provider_clients_guard on public.provider_clients;
create trigger provider_clients_guard
  before insert or update on public.provider_clients
  for each row execute function private.provider_clients_guard();

-- bookings INSERT: derive provider and lock all snapshots server-side.
-- Runs as the INVOKER on purpose: the service must be readable by the caller
-- under RLS (own service for providers, visible service for clients).
create or replace function private.bookings_before_insert()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_service  record;
  v_provider record;
begin
  select s.provider_id, s.title, s.price, s.duration_minutes, s.is_active into v_service
  from public.services s where s.id = new.service_id;
  if not found or not v_service.is_active then
    raise exception 'השירות אינו זמין' using errcode = '23514';
  end if;
  select pr.default_cancellation_pct, pr.cancellation_fee_cap, pr.free_cancel_hours into v_provider
  from public.providers pr where pr.id = v_service.provider_id;

  new.provider_id                   := v_service.provider_id;
  new.service_title_snapshot        := v_service.title;
  new.service_price_snapshot        := v_service.price;
  new.duration_minutes_snapshot     := v_service.duration_minutes;
  new.ends_at                       := new.scheduled_at + make_interval(mins => v_service.duration_minutes);
  new.cancellation_fee_pct_snapshot := v_provider.default_cancellation_pct;
  new.cancellation_fee_cap_snapshot := v_provider.cancellation_fee_cap;
  new.free_cancel_hours_snapshot    := v_provider.free_cancel_hours;

  if not private.is_privileged() then
    if new.scheduled_at <= now() then
      raise exception 'יש לבחור מועד עתידי' using errcode = '23514';
    end if;
    -- A client booking for themselves must have a saved card and have
    -- accepted the provider's current policy (the UI gates this too).
    -- Provider-created bookings are exempt (e.g. cash clients).
    if auth.uid() = new.client_id
       and not private.client_booking_ready(new.provider_id, new.client_id) then
      raise exception 'יש להגדיר אמצעי תשלום ולאשר את מדיניות הביטולים לפני קביעת תור' using errcode = '42501';
    end if;
    new.status                     := 'scheduled';
    new.charged_amount             := 0;
    new.tranzila_confirmation_code := null;
    new.tranzila_response_code     := null;
    new.cancelled_at               := null;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_before_insert on public.bookings;
create trigger bookings_before_insert
  before insert on public.bookings
  for each row execute function private.bookings_before_insert();

-- bookings UPDATE by end users: only these transitions are allowed.
--   provider: scheduled -> completed | cancelled_free ; charge_failed -> cancelled_free (waive)
--   client  : scheduled -> cancelled_free, only before the free-cancellation deadline
-- Charged cancellations go exclusively through lock/finalize_booking_charge (service_role).
create or replace function private.bookings_guard_update()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if new.status in ('cancelled_free', 'cancelled_charged', 'charge_failed')
     and old.status not in ('cancelled_free', 'cancelled_charged', 'charge_failed') then
    new.cancelled_at := coalesce(new.cancelled_at, now());
  end if;

  if private.is_privileged() or new.status = old.status then
    return new;
  end if;

  if v_uid = old.provider_id then
    if (old.status = 'scheduled'     and new.status in ('completed', 'cancelled_free'))
    or (old.status = 'charge_failed' and new.status = 'cancelled_free') then
      return new;
    end if;
  elsif v_uid = old.client_id then
    if old.status = 'scheduled' and new.status = 'cancelled_free' then
      if now() <= old.scheduled_at - make_interval(hours => old.free_cancel_hours_snapshot) then
        return new;
      end if;
      raise exception 'חלף המועד לביטול ללא חיוב' using errcode = '42501';
    end if;
  end if;

  raise exception 'שינוי סטטוס לא חוקי' using errcode = '42501';
end;
$$;

drop trigger if exists bookings_guard_update on public.bookings;
create trigger bookings_guard_update
  before update on public.bookings
  for each row execute function private.bookings_guard_update();

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.providers         enable row level security;
alter table public.clients           enable row level security;
alter table public.services          enable row level security;
alter table public.provider_clients  enable row level security;
alter table public.bookings          enable row level security;

-- profiles ------------------------------------------------------------------
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists profiles_select_my_clients on public.profiles;
create policy profiles_select_my_clients on public.profiles
  for select to authenticated using (private.is_client_of(id, auth.uid()));

drop policy if exists profiles_select_my_providers on public.profiles;
create policy profiles_select_my_providers on public.profiles
  for select to authenticated using (private.has_active_link(id, auth.uid()));

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- providers -----------------------------------------------------------------
drop policy if exists providers_select_self on public.providers;
create policy providers_select_self on public.providers
  for select to authenticated using (id = auth.uid());

-- Closed discovery: a client sees a provider only through an ACTIVE link.
drop policy if exists providers_select_linked on public.providers;
create policy providers_select_linked on public.providers
  for select to authenticated using (private.has_active_link(id, auth.uid()));

drop policy if exists providers_update_self on public.providers;
create policy providers_update_self on public.providers
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- clients -------------------------------------------------------------------
drop policy if exists clients_select_self on public.clients;
create policy clients_select_self on public.clients
  for select to authenticated using (id = auth.uid());

drop policy if exists clients_select_my_clients on public.clients;
create policy clients_select_my_clients on public.clients
  for select to authenticated using (private.is_client_of(id, auth.uid()));

-- services ------------------------------------------------------------------
drop policy if exists services_provider_all on public.services;
create policy services_provider_all on public.services
  for all to authenticated
  using (provider_id = auth.uid())
  with check (provider_id = auth.uid() and private.current_role() = 'provider');

-- Active link + is_active + not in hidden_service_ids.
drop policy if exists services_select_client on public.services;
create policy services_select_client on public.services
  for select to authenticated using (private.client_can_see_service(id, auth.uid()));

-- provider_clients ----------------------------------------------------------
drop policy if exists pc_provider_select on public.provider_clients;
create policy pc_provider_select on public.provider_clients
  for select to authenticated using (provider_id = auth.uid());

drop policy if exists pc_provider_insert on public.provider_clients;
create policy pc_provider_insert on public.provider_clients
  for insert to authenticated
  with check (provider_id = auth.uid() and private.current_role() = 'provider');

drop policy if exists pc_provider_update on public.provider_clients;
create policy pc_provider_update on public.provider_clients
  for update to authenticated
  using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- Providers may withdraw an invite that was never accepted.
drop policy if exists pc_provider_delete on public.provider_clients;
create policy pc_provider_delete on public.provider_clients
  for delete to authenticated using (provider_id = auth.uid() and status = 'invited');

-- Clients see their own link rows (safe columns only, see grants).
drop policy if exists pc_client_select on public.provider_clients;
create policy pc_client_select on public.provider_clients
  for select to authenticated using (client_id = auth.uid());

-- bookings ------------------------------------------------------------------
drop policy if exists bookings_select_own on public.bookings;
create policy bookings_select_own on public.bookings
  for select to authenticated using (provider_id = auth.uid() or client_id = auth.uid());

drop policy if exists bookings_insert_client on public.bookings;
create policy bookings_insert_client on public.bookings
  for insert to authenticated
  with check (client_id = auth.uid() and private.client_can_see_service(service_id, auth.uid()));

drop policy if exists bookings_insert_provider on public.bookings;
create policy bookings_insert_provider on public.bookings
  for insert to authenticated
  with check (provider_id = auth.uid() and private.has_active_link(auth.uid(), client_id));

drop policy if exists bookings_update_own on public.bookings;
create policy bookings_update_own on public.bookings
  for update to authenticated
  using (provider_id = auth.uid() or client_id = auth.uid())
  with check (provider_id = auth.uid() or client_id = auth.uid());

-- -----------------------------------------------------------------------------
-- Privileges (column-level => secrets are unreachable from the browser)
-- Supabase grants ALL on public tables to anon/authenticated by default,
-- so start from zero and add back only what is needed.
-- -----------------------------------------------------------------------------
revoke all on public.profiles, public.providers, public.clients, public.services,
              public.provider_clients, public.bookings
  from anon, authenticated;

grant select (id, full_name, email, phone, role, created_at) on public.profiles to authenticated;
grant update (full_name, phone)                               on public.profiles to authenticated;

grant select (id, business_name, default_cancellation_pct, cancellation_fee_cap, free_cancel_hours,
              tranzila_supplier, has_tranzila_password, created_at)
  on public.providers to authenticated;
grant update (business_name, default_cancellation_pct, cancellation_fee_cap, free_cancel_hours,
              tranzila_supplier)
  on public.providers to authenticated;
-- tranzila_pw_encrypted: service_role only (set via server API route).

grant select (id, created_at) on public.clients to authenticated;

grant select, delete                                                   on public.services to authenticated;
grant insert (provider_id, title, price, duration_minutes, is_active)  on public.services to authenticated;
grant update (title, price, duration_minutes, is_active)               on public.services to authenticated;

grant select (id, provider_id, client_id, status, invite_token, invited_name, invited_email,
              invited_phone, hidden_service_ids, card_expiry, card_last4, has_payment_method,
              terms_accepted_at, terms_pct_snapshot, terms_cap_snapshot, terms_free_hours_snapshot,
              created_at)
  on public.provider_clients to authenticated;
grant insert (provider_id, invited_name, invited_email, invited_phone, hidden_service_ids)
  on public.provider_clients to authenticated;
grant update (status, invited_name, invited_email, invited_phone, hidden_service_ids)
  on public.provider_clients to authenticated;
grant delete on public.provider_clients to authenticated;
-- tranzila_token, terms_accepted_ip, token_setup_nonce_*, card data writes: service_role only.

grant select on public.bookings to authenticated;
grant insert (provider_id, client_id, service_id, scheduled_at) on public.bookings to authenticated;
grant update (status) on public.bookings to authenticated;

grant all on public.profiles, public.providers, public.clients, public.services,
             public.provider_clients, public.bookings
  to service_role;

-- -----------------------------------------------------------------------------
-- RPC functions callable from the browser
-- -----------------------------------------------------------------------------

-- Public preview for the invite landing page (no login needed).
create or replace function public.get_invite_preview(p_token text)
returns table (business_name text) language sql stable security definer set search_path = '' as $$
  select p.business_name
  from public.provider_clients pc join public.providers p on p.id = pc.provider_id
  where pc.invite_token = p_token and pc.status = 'invited';
$$;

-- Called after signup/login when ?invite=<token> is present.
create or replace function public.accept_invite(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.provider_clients%rowtype;
  v_existing public.provider_clients%rowtype;
begin
  if v_uid is null then
    raise exception 'יש להתחבר' using errcode = '28000';
  end if;
  if private.current_role() is distinct from 'client' then
    raise exception 'רק חשבון לקוח יכול לקבל הזמנה' using errcode = '42501';
  end if;

  select * into v_inv from public.provider_clients
  where invite_token = p_token and status = 'invited'
  for update;
  if not found then
    raise exception 'ההזמנה אינה בתוקף או שכבר נוצלה' using errcode = 'P0002';
  end if;

  select * into v_existing from public.provider_clients
  where provider_id = v_inv.provider_id and client_id = v_uid
  for update;

  if found then
    if v_existing.status = 'blocked' then
      raise exception 'הגישה לנותן שירות זה חסומה' using errcode = '42501';
    end if;
    delete from public.provider_clients where id = v_inv.id;  -- already linked
    return v_existing.provider_id;
  end if;

  update public.provider_clients
     set client_id = v_uid, status = 'active', invite_token = null
   where id = v_inv.id;
  return v_inv.provider_id;
end;
$$;

-- Called after every client login: links invites whose email/phone match the
-- user's VERIFIED auth contact details (never the editable profile fields).
create or replace function public.claim_pending_invites()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_phone text;
  v_inv   record;
  v_count int := 0;
begin
  if v_uid is null or private.current_role() is distinct from 'client' then
    return 0;
  end if;

  select case when email_confirmed_at is not null then lower(email) end,
         case when phone_confirmed_at is not null then private.normalize_phone(phone) end
    into v_email, v_phone
  from auth.users where id = v_uid;

  if v_email is null and v_phone is null then
    return 0;
  end if;

  -- Oldest invite per provider wins; later duplicates are skipped because the
  -- pair already exists. The unique (provider_id, client_id) index guards races.
  for v_inv in
    select id, provider_id
    from public.provider_clients
    where status = 'invited'
      and ((v_email is not null and invited_email = v_email)
        or (v_phone is not null and invited_phone = v_phone))
    order by provider_id, created_at
  loop
    if exists (select 1 from public.provider_clients
               where provider_id = v_inv.provider_id and client_id = v_uid) then
      continue;  -- already active or blocked with this provider
    end if;
    update public.provider_clients
       set client_id = v_uid, status = 'active', invite_token = null
     where id = v_inv.id and status = 'invited';
    if found then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- Provider re-issues an invite link (e.g. it leaked or was lost).
create or replace function public.regenerate_invite_token(p_provider_client_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.provider_clients
     set invite_token = v_token
   where id = p_provider_client_id and provider_id = auth.uid() and status = 'invited';
  if not found then
    raise exception 'ההזמנה לא נמצאה' using errcode = 'P0002';
  end if;
  return v_token;
end;
$$;

-- What would cancelling this booking cost right now? (RLS applies: invoker.)
create or replace function public.get_cancellation_quote(p_booking_id uuid)
returns table (is_free boolean, fee numeric, free_until timestamptz)
language sql stable set search_path = '' as $$
  select now() <= b.scheduled_at - make_interval(hours => b.free_cancel_hours_snapshot),
         private.calc_cancellation_fee(b.service_price_snapshot,
                                       b.cancellation_fee_pct_snapshot,
                                       b.cancellation_fee_cap_snapshot),
         b.scheduled_at - make_interval(hours => b.free_cancel_hours_snapshot)
  from public.bookings b
  where b.id = p_booking_id;
$$;

-- -----------------------------------------------------------------------------
-- Server-only functions (service_role). Used by Next.js API routes.
-- -----------------------------------------------------------------------------

-- Atomically moves a booking to 'charge_pending' and returns everything the
-- server needs to call Tranzila. Raises if the actor may not charge.
--   p_actor = auth user id of whoever pressed the button (verified by the API route).
create or replace function public.lock_booking_for_charge(p_booking_id uuid, p_actor uuid)
returns table (
  booking_id uuid, amount numeric, supplier text, password_encrypted text,
  token text, expdate text
) language plpgsql security definer set search_path = '' as $$
declare
  b  public.bookings%rowtype;
  pc public.provider_clients%rowtype;
  p  public.providers%rowtype;
  v_amount numeric;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_actor = b.provider_id then
    if b.status not in ('scheduled', 'charge_failed') then
      raise exception 'BOOKING_NOT_CHARGEABLE' using errcode = '55000';
    end if;
    -- No fee while free cancellation is still possible (retrying a failed
    -- charge is exempt: the appointment was already cancelled late).
    if b.status = 'scheduled'
       and now() <= b.scheduled_at - make_interval(hours => b.free_cancel_hours_snapshot) then
      raise exception 'WITHIN_FREE_WINDOW' using errcode = '55000';
    end if;
  elsif p_actor = b.client_id then
    if b.status <> 'scheduled' then
      raise exception 'BOOKING_NOT_CHARGEABLE' using errcode = '55000';
    end if;
    if now() <= b.scheduled_at - make_interval(hours => b.free_cancel_hours_snapshot) then
      raise exception 'WITHIN_FREE_WINDOW' using errcode = '55000';
    end if;
  else
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into p  from public.providers where id = b.provider_id;
  select * into pc from public.provider_clients
   where provider_id = b.provider_id and client_id = b.client_id;

  -- The booking itself proves consent to its own terms: it could only be
  -- created while the client's accepted terms matched the provider's (see
  -- client_booking_ready), and the fee is computed from the booking's
  -- snapshot. So a later policy change does not block charging old bookings;
  -- only a withdrawn consent (terms_accepted_at cleared) does.
  if pc.terms_accepted_at is null then
    raise exception 'TERMS_NOT_ACCEPTED' using errcode = '55000';
  end if;
  if pc.tranzila_token is null or pc.card_expiry is null then
    raise exception 'NO_PAYMENT_METHOD' using errcode = '55000';
  end if;
  -- Terminal credentials (supplier / password) are validated by the API route,
  -- because mock mode (USE_MOCK_PAYMENTS=true) runs without them.

  v_amount := private.calc_cancellation_fee(b.service_price_snapshot,
                                            b.cancellation_fee_pct_snapshot,
                                            b.cancellation_fee_cap_snapshot);

  update public.bookings set status = 'charge_pending' where id = b.id;

  return query select b.id, v_amount, p.tranzila_supplier, p.tranzila_pw_encrypted,
                      pc.tranzila_token, pc.card_expiry;
end;
$$;

-- Records the Tranzila result on the booking.
create or replace function public.finalize_booking_charge(
  p_booking_id uuid, p_success boolean, p_amount numeric,
  p_response_code text, p_confirmation_code text
) returns public.bookings language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_expected numeric;
begin
  select * into b from public.bookings where id = p_booking_id and status = 'charge_pending' for update;
  if not found then
    raise exception 'BOOKING_NOT_PENDING' using errcode = '55000';
  end if;
  v_expected := private.calc_cancellation_fee(b.service_price_snapshot,
                                              b.cancellation_fee_pct_snapshot,
                                              b.cancellation_fee_cap_snapshot);
  if p_amount is distinct from v_expected then
    raise exception 'AMOUNT_MISMATCH' using errcode = '23514';
  end if;
  update public.bookings
     set status                     = case when p_success then 'cancelled_charged'::public.booking_status
                                           else 'charge_failed'::public.booking_status end,
         charged_amount             = case when p_success then p_amount else 0 end,
         tranzila_response_code     = p_response_code,
         tranzila_confirmation_code = p_confirmation_code
   where id = p_booking_id and status = 'charge_pending'
  returning * into b;
  return b;
end;
$$;

-- Supabase auto-grants EXECUTE on public functions to anon/authenticated:
-- lock down every RPC explicitly.
revoke all on function public.get_invite_preview(text)              from public, anon, authenticated;
revoke all on function public.accept_invite(text)                   from public, anon, authenticated;
revoke all on function public.claim_pending_invites()               from public, anon, authenticated;
revoke all on function public.regenerate_invite_token(uuid)         from public, anon, authenticated;
revoke all on function public.get_cancellation_quote(uuid)          from public, anon, authenticated;
revoke all on function public.lock_booking_for_charge(uuid, uuid)   from public, anon, authenticated;
revoke all on function public.finalize_booking_charge(uuid, boolean, numeric, text, text)
                                                                    from public, anon, authenticated;

grant execute on function public.get_invite_preview(text)       to anon, authenticated;
grant execute on function public.accept_invite(text)            to authenticated;
grant execute on function public.claim_pending_invites()        to authenticated;
grant execute on function public.regenerate_invite_token(uuid)  to authenticated;
grant execute on function public.get_cancellation_quote(uuid)   to authenticated;
grant execute on all functions in schema public to service_role;

-- One-time cleanup for rows created before phone normalization existed.
update public.provider_clients
   set invited_phone = private.normalize_phone(invited_phone)
 where invited_phone is not null
   and invited_phone is distinct from private.normalize_phone(invited_phone);
