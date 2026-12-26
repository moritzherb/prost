-- A Supabase-like shell on plain PostgreSQL, for the concurrency check only (run.sh): the three API
-- roles, auth.uid() from the request claim, auth.users with created_at, and auth.identities (provider).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  -- Owns the schema, as Supabase's postgres role does: no superuser.
  if not exists (select 1 from pg_roles where rolname = 'prost_owner') then create role prost_owner nologin bypassrls; end if;
exception when duplicate_object or unique_violation then null; -- run.sh's other part has just made the same four roles, in one transaction
end $$;
create schema auth;
create table auth.users (id uuid primary key, created_at timestamptz not null default now(), is_anonymous boolean not null default false, email text, email_confirmed_at timestamptz);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id), provider text not null);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant all on schema public to prost_owner with grant option;
grant usage on schema auth to prost_owner;
grant select, references on all tables in schema auth to prost_owner;
grant execute on function auth.uid() to prost_owner;
do $$ begin execute format('grant create on database %I to prost_owner', current_database()); end $$;
alter default privileges for role prost_owner in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role prost_owner in schema public grant all on functions to anon, authenticated, service_role;
-- Supabase Storage's two tables, for the stories' files (20270115000000_story_media.sql).
create schema storage authorization prost_owner;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, unique (bucket_id, name));
alter table storage.objects enable row level security;
alter table storage.buckets owner to prost_owner;
alter table storage.objects owner to prost_owner;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
