-- Season Pass (spec §8): seasons, an idempotent XP ledger and reward claims.
--
-- Nothing about a season is decided in the app: its dates, XP per game, levels and rewards are a
-- row in public.seasons that the owner adds (service role, dashboard). With no running season the
-- app shows "no season running". Two tracks: free for everyone, premium for Premium or that
-- season's pass. Retroactive: XP earned before buying counts, so premium rewards of levels already
-- reached can be claimed the moment the premium track is unlocked.
--
-- Rollback: supabase/rollbacks/20261208000200_progress_down.sql.

create table public.seasons (
  id text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  name text not null check (char_length(name) between 1 and 40),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  xp_per_game int not null check (xp_per_game between 1 and 1000),
  -- [{"xp": 100, "free": {"item": "card-back:gold"} | null, "premium": {...} | null}, ...], xp rising.
  levels jsonb not null check (jsonb_typeof(levels) = 'array' and jsonb_array_length(levels) between 1 and 200)
);
alter table public.seasons enable row level security;
revoke all on table public.seasons from anon, authenticated;

-- One row per thing that earned XP: the same event sent twice counts once.
create table public.xp_events (
  owner uuid not null,
  season text not null references public.seasons (id) on delete cascade,
  event text not null check (event ~ '^[a-z0-9:-]{1,64}$'),
  xp int not null check (xp > 0),
  created_at timestamptz not null default now(),
  primary key (owner, season, event)
);
create index xp_events_owner_day on public.xp_events (owner, created_at);
alter table public.xp_events enable row level security;
revoke all on table public.xp_events from anon, authenticated;

create table public.season_claims (
  owner uuid not null,
  season text not null references public.seasons (id) on delete cascade,
  level int not null check (level >= 0),
  track text not null check (track in ('free', 'premium')),
  created_at timestamptz not null default now(),
  primary key (owner, season, level, track)
);
alter table public.season_claims enable row level security;
revoke all on table public.season_claims from anon, authenticated;

-- The running season with this user's XP and claims; null when none is running.
create or replace function public.season_current()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
    'xp_per_game', s.xp_per_game, 'levels', s.levels,
    'xp', coalesce((select sum(e.xp) from public.xp_events e where e.owner = auth.uid() and e.season = s.id), 0),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('level', c.level, 'track', c.track)) from public.season_claims c where c.owner = auth.uid() and c.season = s.id), '[]'::jsonb),
    'premium', private.has_entitlement(auth.uid(), 'season_pass:' || s.id)
  )
  from public.seasons s
  where now() >= s.starts_at and now() < s.ends_at
  order by s.starts_at desc
  limit 1;
$$;

-- A game finished: its XP in the running season, once per event id. Returns the season XP
-- (null: no season running, nothing counted). At most 60 events a day, so a script can't farm a
-- whole pass in an evening.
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
  if (select count(*) from public.xp_events where owner = me and created_at > now() - interval '1 day') >= 60 then
    raise exception 'too many' using errcode = '54000';
  end if;
  insert into public.xp_events (owner, season, event, xp) values (me, s.id, p_event, s.xp_per_game)
  on conflict do nothing;
  return (select coalesce(sum(xp), 0) from public.xp_events where owner = me and season = s.id);
end;
$$;

-- Claim a level's reward on a track. Idempotent; returns the reward (null: that level has none there).
-- Claims stay open after the season ends: what was earned is kept.
create or replace function public.season_claim(p_season text, p_level int, p_track text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.seasons;
  lv jsonb;
  have int;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into s from public.seasons where id = p_season;
  if not found or p_track not in ('free', 'premium') or p_level < 0 or p_level >= jsonb_array_length(s.levels) then
    raise exception 'no such level' using errcode = 'P0002';
  end if;
  lv := s.levels -> p_level;
  select coalesce(sum(xp), 0) into have from public.xp_events where owner = me and season = s.id;
  if have < coalesce((lv ->> 'xp')::int, 2147483647) then raise exception 'not reached' using errcode = '22023'; end if;
  if p_track = 'premium' and not private.has_entitlement(me, 'season_pass:' || s.id) then
    raise exception 'premium track' using errcode = '42501';
  end if;
  if jsonb_typeof(lv -> p_track) is distinct from 'object' then return null; end if;
  insert into public.season_claims (owner, season, level, track) values (me, s.id, p_level, p_track)
  on conflict do nothing;
  return lv -> p_track;
end;
$$;

-- Every reward this user claimed, in every season: the app adds them to what is owned.
create or replace function public.season_rewards()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(s.levels -> c.level -> c.track), '[]'::jsonb)
  from public.season_claims c join public.seasons s on s.id = c.season
  where c.owner = auth.uid();
$$;

-- "Delete my data" also forgets XP and claims.
create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  g uuid;
begin
  if me is null then return; end if;
  delete from public.backups where owner = me;
  delete from public.boards where owner = me;
  delete from public.shared_content where owner = me;
  delete from public.content_reports where reporter = me;
  -- Groups this user owns pass on (or end), as when leaving them.
  for g in select group_id from public.group_members where user_id = me loop
    perform public.group_leave(g);
  end loop;
  delete from private.friend_request_log where user_id = me;
  -- Requests, friendships, blocks, memberships and activity go with the profile (on delete cascade).
  delete from public.social_profiles where user_id = me;
  delete from public.xp_events where owner = me;
  delete from public.season_claims where owner = me;
end;
$$;

revoke all on function public.season_current() from public, anon;
revoke all on function public.xp_game(text) from public, anon;
revoke all on function public.season_claim(text, int, text) from public, anon;
revoke all on function public.season_rewards() from public, anon;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.season_current() to authenticated;
grant execute on function public.xp_game(text) to authenticated;
grant execute on function public.season_claim(text, int, text) to authenticated;
grant execute on function public.season_rewards() to authenticated;
grant execute on function public.delete_my_data() to authenticated;
