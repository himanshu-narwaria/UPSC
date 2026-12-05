-- A minimal stand-in for what a fresh Supabase project provides, so schema.sql and access-test.sql load in
-- plain Postgres (PGlite) for the tests in src/lib/cloud/schema.pgtest.ts. It mirrors: the roles anon,
-- authenticated and service_role; auth.users; auth.uid(); and Supabase's default privileges on schema public
-- (every new table, function and sequence is granted to anon and authenticated, which is why schema.sql
-- revokes what it does not want).
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  aud text,
  role text,
  email_confirmed_at timestamptz,
  created_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
