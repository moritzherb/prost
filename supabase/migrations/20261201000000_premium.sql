-- prost! Premium on the server.
--   * entitlements: what each user owns, copied from RevenueCat by its webhook
--     (supabase/functions/revenuecat-webhook). Only that function (service_role) writes it; a
--     phone reads its own rows. Server functions that need Premium ask private.has_entitlement.
-- The app's own copy (src/premium/entitlements.ts) decides what shows; this decides what the
-- server does. The two follow the same rules.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

/* ---------- Entitlements ---------- */

create table public.entitlements (
  user_id uuid not null,
  entitlement text not null check (entitlement ~ '^(premium|no_ads|(season_pass|item):[a-z0-9][a-z0-9._-]{0,63})$'),
  -- null: never runs out (a one-time purchase).
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, entitlement)
);
alter table public.entitlements enable row level security;
create policy "entitlements: own rows" on public.entitlements for select to authenticated using (user_id = (select auth.uid()));
revoke all on table public.entitlements from anon, authenticated;
grant select on table public.entitlements to authenticated;

-- Whether a user owns `p_required` now. Premium covers No Ads, every season pass and every item.
-- Not callable by phones: only other functions here use it.
create or replace function private.has_entitlement(p_user uuid, p_required text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = p_user
      and (e.expires_at is null or e.expires_at > now())
      and (
        e.entitlement = p_required
        or (e.entitlement = 'premium' and (p_required = 'no_ads' or p_required like 'season_pass:%' or p_required like 'item:%'))
      )
  );
$$;
revoke all on function private.has_entitlement(uuid, text) from public, anon, authenticated;

-- This phone's entitlements that still run (RLS: its own rows only).
create or replace function public.my_entitlements()
returns table (entitlement text, expires_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.entitlement, e.expires_at from public.entitlements e
  where e.user_id = (select auth.uid()) and (e.expires_at is null or e.expires_at > now());
$$;
revoke all on function public.my_entitlements() from public, anon;
grant execute on function public.my_entitlements() to authenticated;

-- The webhook's sync: the user's whole current set from RevenueCat, [{ "id": …, "expires_at": … }],
-- replacing what was there (a replayed webhook only syncs again).
create or replace function public.set_entitlements(p_user uuid, p_rows jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Anything but a list (null included) is refused, so a bad call never wipes a user.
  if p_user is null or coalesce(jsonb_typeof(p_rows), '') <> 'array' then raise exception 'bad entitlements' using errcode = '22023'; end if;
  -- One sync per user at a time (two webhooks at once): the later one replaces, never interleaves.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  delete from public.entitlements where user_id = p_user;
  -- The same entitlement twice (two store products): the longer one counts, null (never ends) longest.
  insert into public.entitlements (user_id, entitlement, expires_at)
  select p_user, r ->> 'id', case when bool_or(r ->> 'expires_at' is null) then null else max((r ->> 'expires_at')::timestamptz) end
  from jsonb_array_elements(p_rows) r
  group by r ->> 'id';
end;
$$;
revoke all on function public.set_entitlements(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.set_entitlements(uuid, jsonb) to service_role;
grant select, insert, delete on table public.entitlements to service_role;

/* ---------- Shared content (presets, decks, rides, challenges…) ---------- */

-- A preset shared with a 6-letter code. Sharing is Premium, checked here (not on the phone);
-- loading needs only the code. The app checks `data` against the game's own rules before use.
create table public.shared_content (
  code text primary key check (code ~ '^[A-HJKMNP-Z2-9]{6}$'),
  owner uuid not null default auth.uid(),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  kind text not null check (kind ~ '^[a-z0-9-]{1,32}$'),
  version int not null check (version between 1 and 1000),
  name text not null check (char_length(name) between 1 and 40),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 65536),
  created_at timestamptz not null default now()
);
create index shared_content_owner on public.shared_content (owner);
alter table public.shared_content enable row level security;
create policy "shared_content: own rows" on public.shared_content for select to authenticated using (owner = (select auth.uid()));
revoke all on table public.shared_content from anon, authenticated;
grant select on table public.shared_content to authenticated;

create or replace function public.share_content(p_game text, p_kind text, p_version int, p_name text, p_data jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_code text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.has_entitlement(me, 'premium') then raise exception 'premium only' using errcode = '42501'; end if;
  if (select count(*) from public.shared_content where owner = me) >= 200 then
    raise exception 'too much shared' using errcode = '54000';
  end if;
  loop
    new_code := public.random_code(6);
    begin
      insert into public.shared_content (code, owner, game, kind, version, name, data)
      values (new_code, me, p_game, p_kind, p_version, left(coalesce(nullif(trim(p_name), ''), 'Preset'), 40), p_data);
      return new_code;
    exception when unique_violation then
      -- That code is taken: draw another.
    end;
  end loop;
end;
$$;

create or replace function public.get_content(p_code text)
returns table (game text, kind text, version int, name text, data jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select c.game, c.kind, c.version, c.name, c.data from public.shared_content c where c.code = upper(trim(p_code));
$$;

create or replace function public.unshare_content(p_code text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.shared_content where code = upper(trim(p_code)) and owner = auth.uid();
$$;

-- Reports of shared content, for a person to look at (Supabase dashboard). Nobody reads them from the app.
create table public.content_reports (
  id bigint generated always as identity primary key,
  code text not null references public.shared_content (code) on delete cascade,
  reporter uuid not null,
  reason text not null check (char_length(reason) between 1 and 200),
  created_at timestamptz not null default now()
);
create index content_reports_code on public.content_reports (code);
create index content_reports_reporter on public.content_reports (reporter, created_at);
alter table public.content_reports enable row level security;
revoke all on table public.content_reports from anon, authenticated;

create or replace function public.report_content(p_code text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if (select count(*) from public.content_reports where reporter = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports' using errcode = '54000';
  end if;
  insert into public.content_reports (code, reporter, reason)
  select c.code, me, left(trim(p_reason), 200) from public.shared_content c where c.code = upper(trim(p_code));
end;
$$;

-- "Delete my data", now with shared content and reports too (replaces the first migration's version).
-- Entitlements stay: they are the store's purchase records, not the user's content, and a lifetime
-- purchase would otherwise never come back (no webhook follows). The store keeps them anyway.
create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then return; end if;
  delete from public.backups where owner = me;
  delete from public.boards where owner = me;
  delete from public.shared_content where owner = me;
  delete from public.content_reports where reporter = me;
end;
$$;

revoke all on function public.share_content(text, text, int, text, jsonb) from public, anon;
revoke all on function public.unshare_content(text) from public, anon;
revoke all on function public.report_content(text, text) from public, anon;
revoke all on function public.get_content(text) from public;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.share_content(text, text, int, text, jsonb) to authenticated;
grant execute on function public.unshare_content(text) to authenticated;
grant execute on function public.report_content(text, text) to authenticated;
grant execute on function public.get_content(text) to anon, authenticated;
grant execute on function public.delete_my_data() to authenticated;
