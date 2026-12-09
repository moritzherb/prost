-- Undo supabase/migrations/20261210000000_verified_sessions.sql (by hand, only if needed). Sessions,
-- plays, wins, the XP ledger and achievement unlocks are dropped with their tables; the flat
-- client-reported XP path (xp_events, xp_game, seasons.xp_per_game) comes back, empty.

drop function public.session_open(text, boolean);
drop function public.session_join(uuid);
drop function public.session_begin(uuid);
drop function public.session_finish(uuid, boolean, uuid, boolean);
drop function public.session_settle(uuid);
drop function public.achievements_mine();
drop function private.settle_win(uuid, boolean);
drop function private.game_xp(text, text, numeric);
drop function private.evaluate_achievements(uuid);
drop function private.achievement_award(uuid, text);
drop function private.leave_open_seats(uuid, uuid);
drop function private.season_progress(uuid, text);
drop function private.real_participants(uuid, text);
drop function private.qualifies(uuid, timestamptz, text);
drop function private.linked(uuid);
drop function private.current_season();
drop function private.lock_xp(uuid);
drop function private.game_day(timestamptz);
drop table private.achievement_unlocks, private.xp_ledger, private.wins, private.plays, private.session_seats,
  private.game_sessions, private.achievements, private.season_rules, private.games;

-- Seasons hold no rows before a launch; a row added since gets 1 XP a game until it is edited.
alter table public.seasons add column xp_per_game int not null default 1 check (xp_per_game between 1 and 1000);
alter table public.seasons alter column xp_per_game drop default;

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


revoke all on function public.xp_game(text) from public, anon;
grant execute on function public.xp_game(text) to authenticated;
