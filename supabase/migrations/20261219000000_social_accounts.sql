-- Phase 4.4 (docs/PHASE4_ACCOUNTS.md): friends by username, "active now" for friends, and verified
-- statistics on profiles. Written and tested in PGlite only; NOT applied to any database. Needs
-- 20261218000000_accounts.sql and everything before it.

/* ---------- Active now ---------- */

-- When the app was last open (a heartbeat every few minutes while it is), and whether friends may see it.
alter table public.social_profiles
  add column last_seen timestamptz,
  add column show_online boolean not null default true;

-- How recent a heartbeat counts as "active now".
create function private.online_window()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '5 minutes' $$;

-- The app is open. Writes at most once a minute; nothing without a profile or with the switch off.
create function public.social_heartbeat()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.social_profiles set last_seen = now()
  where user_id = auth.uid() and show_online and (last_seen is null or last_seen < now() - interval '1 minute');
$$;

-- Show or hide "active now" from friends. Hiding also forgets the last heartbeat.
create function public.social_online(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.social_profiles
    set show_online = coalesce(p_on, show_online),
        last_seen = case when coalesce(p_on, show_online) then last_seen end
  where user_id = private.me();
end;
$$;

-- The caller's profile, now with the online switch and their username.
drop function public.social_me();
create function public.social_me()
returns table (handle text, name text, color text, show_activity boolean, show_stats boolean, show_online boolean, username text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle, p.name, p.color, p.show_activity, p.show_stats, p.show_online, a.username
  from public.social_profiles p left join public.account_profiles a on a.user_id = p.user_id
  where p.user_id = auth.uid();
$$;

-- Friends, requests and blocks, now with each one's username (if they have an account) and, for
-- friends only, whether they are active now (only if they allow it).
drop function public.social_friends();
create function public.social_friends()
returns table (handle text, name text, color text, state text, username text, online boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.me() as id),
  rows as (
    select f.a as x, f.b as y, 'friend' as state from public.friendships f, me where f.a = me.id or f.b = me.id
    union all
    select r.from_user, r.to_user, 'incoming' from public.friend_requests r, me where r.to_user = me.id
    union all
    select r.from_user, r.to_user, 'outgoing' from public.friend_requests r, me where r.from_user = me.id
    union all
    select b.blocker, b.blocked, 'blocked' from public.blocks b, me where b.blocker = me.id
  )
  select p.handle, p.name, p.color, rows.state, a.username,
    case when rows.state = 'friend' then p.show_online and coalesce(p.last_seen > now() - private.online_window(), false) end
  from rows, me, public.social_profiles p
  left join public.account_profiles a on a.user_id = p.user_id
  where p.user_id = case when rows.x = me.id then rows.y else rows.x end;
$$;

/* ---------- Friends by username ---------- */

-- Ask someone by their username: the same as by friend code (friend_add, which counts the lookup).
-- 'not-found' also for a name without a friend profile, or a blocked pair.
create function public.friend_add_username(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  h text;
begin
  select sp.handle into h
  from public.account_profiles a join public.social_profiles sp on sp.user_id = a.user_id
  where lower(a.username) = lower(trim(coalesce(p_name, ''))) and a.user_id <> me;
  if h is null then
    -- A miss counts too, so names can't be tried for free.
    perform private.lookup(me);
    return 'not-found';
  end if;
  return public.friend_add(h);
end;
$$;

/* ---------- Verified statistics ---------- */

-- What the server verified for a user: games played (private.plays), room wins, room losses (a
-- verified game someone else won), achievements, and games per game (the 40 most played).
create function private.verified_stats(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'games', (select count(*) from private.plays where owner = p_user),
    'wins', (select count(*) from private.wins where winner = p_user),
    'losses', (select count(*) from private.plays p join private.wins w on w.session = p.session where p.owner = p_user and w.winner <> p_user),
    'achievements', (select count(*) from private.achievement_unlocks where owner = p_user),
    'by_game', coalesce((
      select jsonb_object_agg(game, n) from (
        select game, count(*) as n from private.plays where owner = p_user group by game order by n desc, game limit 40
      ) top
    ), '{}'::jsonb)
  )
$$;

-- The caller's verified statistics, or (with a friend code) a friend's totals, if they share their
-- stats. A friend's games per game stay out: game by game is the Premium head-to-head
-- (friends_board). null for anyone else, so it can't tell strangers apart from friends who don't share.
create function public.profile_stats(p_handle text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if p_handle is null then return private.verified_stats(me); end if;
  them := private.by_handle(private.me(), p_handle);
  if them is null or not private.are_friends(me, them)
     or not exists (select 1 from public.social_profiles where user_id = them and show_stats) then
    return null;
  end if;
  return private.verified_stats(them) - 'by_game';
end;
$$;

/* ---------- Grants ---------- */

revoke all on function private.online_window(), private.verified_stats(uuid) from public, anon, authenticated;
revoke all on function public.social_heartbeat(), public.social_online(boolean), public.social_me(), public.social_friends(),
  public.friend_add_username(text), public.profile_stats(text) from public, anon;
grant execute on function public.social_heartbeat(), public.social_online(boolean), public.social_me(), public.social_friends(),
  public.friend_add_username(text), public.profile_stats(text) to authenticated;
