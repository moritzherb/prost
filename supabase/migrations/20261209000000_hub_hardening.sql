-- Hardening of the Hub migrations (20261208000000_social, 20261208000100_backup_sync,
-- 20261208000200_progress), found in the release audit of 2026-12-09. A corrective migration
-- instead of editing those files, in case they were applied somewhere already.
--
--   1. social_join: its retry loop caught every unique violation. Two first joins of the same
--      user at once (a double tap, two tabs) collided on the primary key and looped until the
--      statement timed out. Now only a taken friend code draws again.
--   2. Looking someone up by friend code (friend_add) or a group by its code (group_join): at most
--      100 lookups a day per user. Group codes are 6 letters; without a limit a script could
--      walk them and join strangers' groups (their names and activity).
--   3. The 200-friend limit is checked for both people, not only the one accepting.
--   4. xp_game: the 60-a-day cap is counted under a per-user lock, so parallel calls can't pass it.
--   5. sync_backup: at most once a minute per user (the app syncs at most every 10 minutes), so
--      a script can't rewrite a 4 MB backup in a loop.
--
-- Rollback: supabase/rollbacks/20261209000000_hub_hardening_down.sql.

-- Lookups by code (friend or group), kept a day.
create table private.code_lookups (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index code_lookups_user on private.code_lookups (user_id, at);

-- Count one lookup for this user; refuses (54000) past 100 in a day. Serialized per user.
create or replace function private.lookup(p_me uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('prost:lookup:' || p_me::text, 0));
  delete from private.code_lookups where user_id = p_me and at < now() - interval '1 day';
  if (select count(*) from private.code_lookups where user_id = p_me) >= 100 then
    raise exception 'too many lookups' using errcode = '54000';
  end if;
  insert into private.code_lookups (user_id) values (p_me);
end;
$$;
revoke all on function private.lookup(uuid) from public, anon, authenticated;

create or replace function public.social_join(p_name text, p_color text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  h text;
  clean_name text := left(coalesce(nullif(trim(p_name), ''), 'Player'), 18);
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  loop
    select handle into h from public.social_profiles where user_id = me;
    if h is not null then
      update public.social_profiles set name = clean_name, color = lower(p_color), updated_at = now() where user_id = me;
      return h;
    end if;
    begin
      -- Already joined meanwhile (a second call at the same moment): the loop reads that profile.
      insert into public.social_profiles (user_id, handle, name, color) values (me, public.random_code(8), clean_name, lower(p_color))
      on conflict (user_id) do nothing;
    exception when unique_violation then
      -- That friend code is taken: draw another.
    end;
  end loop;
end;
$$;

create or replace function public.friend_add(p_handle text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  them uuid;
begin
  perform private.lookup(me);
  them := private.by_handle(me, p_handle);
  if them is null then return 'not-found'; end if;
  if private.are_friends(me, them) then return 'friends'; end if;
  if exists (select 1 from public.friend_requests where from_user = them and to_user = me) then
    if (select count(*) from public.friendships where a = me or b = me) >= 200
       or (select count(*) from public.friendships where a = them or b = them) >= 200 then
      raise exception 'too many friends' using errcode = '54000';
    end if;
    delete from public.friend_requests where (from_user = them and to_user = me) or (from_user = me and to_user = them);
    insert into public.friendships (a, b) values (least(me, them), greatest(me, them)) on conflict do nothing;
    return 'friends';
  end if;
  if exists (select 1 from public.friend_requests where from_user = me and to_user = them) then return 'requested'; end if;
  -- Against spam: 30 requests a day, 50 waiting at once.
  delete from private.friend_request_log where at < now() - interval '1 day';
  if (select count(*) from private.friend_request_log where user_id = me) >= 30
     or (select count(*) from public.friend_requests where from_user = me) >= 50 then
    raise exception 'too many requests' using errcode = '54000';
  end if;
  insert into private.friend_request_log (user_id) values (me);
  insert into public.friend_requests (from_user, to_user) values (me, them) on conflict do nothing;
  return 'requested';
end;
$$;

create or replace function public.friend_answer(p_handle text, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  them uuid := private.by_handle(me, p_handle);
begin
  if them is null or not exists (select 1 from public.friend_requests where from_user = them and to_user = me) then return; end if;
  if p_accept and (
    (select count(*) from public.friendships where a = me or b = me) >= 200
    or (select count(*) from public.friendships where a = them or b = them) >= 200
  ) then
    raise exception 'too many friends' using errcode = '54000';
  end if;
  delete from public.friend_requests where from_user = them and to_user = me;
  if p_accept then
    insert into public.friendships (a, b) values (least(me, them), greatest(me, them)) on conflict do nothing;
  end if;
end;
$$;

create or replace function public.group_join(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  g uuid;
begin
  perform private.lookup(me);
  select s.id into g from public.social_groups s where s.code = upper(trim(p_code));
  if g is null then return 'not-found'; end if;
  if exists (select 1 from public.group_members where group_id = g and user_id = me) then return 'joined'; end if;
  -- The group's row lock: two joins at once can't both take the 30th seat.
  perform 1 from public.social_groups where id = g for update;
  if (select count(*) from public.group_members where group_id = g) >= 30 then return 'full'; end if;
  if (select count(*) from public.group_members where user_id = me) >= 30 then raise exception 'too many groups' using errcode = '54000'; end if;
  insert into public.group_members (group_id, user_id) values (g, me) on conflict do nothing;
  return 'joined';
end;
$$;

create or replace function public.xp_game(p_event text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.seasons;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into s from public.seasons where now() >= starts_at and now() < ends_at order by starts_at desc limit 1;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('prost:xp:' || me::text, 0));
  if not exists (select 1 from public.xp_events where owner = me and season = s.id and event = p_event)
     and (select count(*) from public.xp_events where owner = me and created_at > now() - interval '1 day') >= 60 then
    raise exception 'too many' using errcode = '54000';
  end if;
  insert into public.xp_events (owner, season, event, xp) values (me, s.id, p_event, s.xp_per_game)
  on conflict do nothing;
  return (select coalesce(sum(xp), 0) from public.xp_events where owner = me and season = s.id);
end;
$$;

create or replace function public.sync_backup(p_data jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if exists (select 1 from public.backups where owner = me and updated_at > now() - interval '1 minute') then
    raise exception 'too soon' using errcode = '54000';
  end if;
  update public.backups set data = p_data, updated_at = now() where owner = me;
  return found;
end;
$$;

-- create or replace keeps each function's grants (authenticated only, from the earlier migrations).
