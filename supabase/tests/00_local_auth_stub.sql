-- Local-only stand-in for Supabase auth schema & roles (do NOT run on Supabase).
-- Usage: createdb t; psql -d t -f 00_local_auth_stub.sql -f ../schema.sql -f 01_rls_test.sql
-- Every line labelled "(expect ERR)" must print ERR; others must succeed.
do $$ begin if not exists (select from pg_roles where rolname = $r$anon$r$) then create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; end if; end $$;
create schema extensions; create schema auth;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, phone text,
  email_confirmed_at timestamptz, phone_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;
