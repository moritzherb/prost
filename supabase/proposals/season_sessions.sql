-- PROPOSAL ONLY: not a migration, not applied anywhere. Reviewed together with
-- docs/SEASON_ECONOMY_PROPOSAL.md, part 4 ("Verified sessions and real participants").
--
-- What it shows: game XP computed by the server from server time, one ledger row per source
-- (unique (owner, source)), a daily gameplay cap counted under a per-user lock, achievements paid
-- once per account, and room wins counted only between real participants.
--
-- No values are fixed here. private.season_rules, private.season_games and private.achievements are
-- filled per season once a model (A, B or C) is approved; the tests fill them with model A.
--
-- Not covered yet (see the doc): evaluating each achievement's condition from the ledger,
-- bank leftovers moving into the next season, the app side (end screens opening sessions).
-- Depends on: 20261103000000_init.sql … 20261209000000_hub_hardening.sql (public.seasons, private).

-- One row per season: the approved model's numbers.
create table private.season_rules (
  season text primary key references public.seasons (id) on delete cascade,
  daily_cap int not null check (daily_cap > 0),
  achievement_release int not null check (achievement_release > 0),
  repeat_from int not null check (repeat_from > 1),
  repeat_factor numeric not null check (repeat_factor > 0 and repeat_factor <= 1),
  win_bonus numeric not null check (win_bonus >= 0 and win_bonus <= 1),
  min_account_age interval not null default interval '7 days',
  min_prior_games int not null default 5 check (min_prior_games >= 0)
);

-- Per season and game: base XP and the time a real game takes (economy.ts, GAME_PROFILES).
create table private.season_games (
  season text not null references public.seasons (id) on delete cascade,
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  base int not null check (base between 1 and 1000),
  floor_s int not null check (floor_s > 0),
  full_s int not null check (full_s > floor_s),
  win text not null check (win in ('room', 'solved', 'none')),
  primary key (season, game)
);

-- Achievement XP by id (once per account, ever).
create table private.achievements (
  id text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  xp int not null check (xp between 1 and 1000)
);

create table private.game_sessions (
  id uuid primary key default gen_random_uuid(),
  host uuid not null,
  season text not null references public.seasons (id) on delete cascade,
  game text not null,
  room boolean not null,
  opened_at timestamptz not null default now(),
  -- Set by the server: at open for one phone, by the host's "start" for a room.
  started_at timestamptz,
  finished_at timestamptz,
  abandoned boolean not null default false,
  foreign key (season, game) references private.season_games (season, game)
);
create index game_sessions_host on private.game_sessions (host, opened_at);

-- A seat is an account, never a typed-in crew name: only a signed-in phone can call session_join.
create table private.session_seats (
  session uuid not null references private.game_sessions (id) on delete cascade,
  account uuid not null,
  joined_at timestamptz not null default now(),
  finished_at timestamptz,
  completed boolean,
  winner uuid,
  primary key (session, account)
);

-- Every XP grant. unique (owner, source): a retry, a replay or a second phone can't pay twice.
create table private.xp_ledger (
  owner uuid not null,
  season text not null references public.seasons (id) on delete cascade,
  source text not null check (source ~ '^(game|win|ach):[a-z0-9-]{1,64}$'),
  kind text not null check (kind in ('game', 'win', 'achievement')),
  game text,
  xp int not null check (xp >= 0),
  game_day date not null,
  created_at timestamptz not null default now(),
  unique (owner, source)
);
create index xp_ledger_day on private.xp_ledger (owner, season, game_day);

create table private.achievement_unlocks (
  owner uuid not null,
  achievement text not null references private.achievements (id),
  unlocked_at timestamptz not null default now(),
  primary key (owner, achievement)
);

-- The game day: 10:00 UTC to 10:00 UTC, by the server's clock. One fixed instant for everyone,
-- so time zones and daylight saving change nothing (economy.ts, gameDay).
create function private.game_day(t timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$ select ((t at time zone 'UTC') - interval '10 hours')::date $$;

create function private.lock_xp(p_owner uuid)
returns void
language sql
set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('prost:season-xp:' || p_owner::text, 0)) $$;

-- Grant up to p_xp under the owner's daily gameplay cap (game and win rows). Caller holds the lock.
create function private.grant_capped(p_owner uuid, p_season text, p_source text, p_kind text, p_game text, p_xp int)
returns int
language plpgsql
set search_path = ''
as $$
declare
  day date := private.game_day(now());
  cap int := (select daily_cap from private.season_rules where season = p_season);
  used int;
  got int;
begin
  select coalesce(sum(xp), 0) into used from private.xp_ledger
  where owner = p_owner and season = p_season and game_day = day and kind in ('game', 'win');
  got := greatest(0, least(p_xp, cap - used));
  insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day)
  values (p_owner, p_season, p_source, p_kind, p_game, got, day)
  on conflict (owner, source) do nothing;
  if not found then return 0; end if;
  return got;
end;
$$;

-- Verified games an account had before a moment (rows written for games that passed the floor).
create function private.verified_games(p_owner uuid, p_before timestamptz)
returns int
language sql
stable
set search_path = ''
as $$ select count(*)::int from private.xp_ledger where owner = p_owner and kind = 'game' and created_at < p_before $$;

-- The real participants of a room session: distinct accounts, in the lobby before the start,
-- finished with a completed report no sooner than the game's floor, old enough and with enough earlier verified games
-- (achievementsProposal.ts, verifiedParticipants).
create function private.real_participants(p_session uuid)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select st.account
  from private.session_seats st
  join private.game_sessions gs on gs.id = st.session
  join private.season_rules r on r.season = gs.season
  join private.season_games g on g.season = gs.season and g.game = gs.game
  join auth.users u on u.id = st.account
  where st.session = p_session
    and gs.started_at is not null
    and st.joined_at <= gs.started_at
    and st.finished_at is not null and st.completed
    and st.finished_at - gs.started_at >= make_interval(secs => g.floor_s)
    and gs.started_at - u.created_at >= r.min_account_age
    and private.verified_games(st.account, gs.started_at) >= r.min_prior_games
$$;

-- Open a session. One phone: it starts now. Room: a lobby until the host starts it.
create function public.session_open(p_game text, p_room boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s text;
  id uuid;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select se.id into s from public.seasons se
  where now() >= se.starts_at and now() < se.ends_at order by se.starts_at desc limit 1;
  -- No season, or an expired one: nothing can be earned.
  if s is null then return null; end if;
  if not exists (select 1 from private.season_games where season = s and game = p_game) then
    raise exception 'unknown game' using errcode = '22023';
  end if;
  perform private.lock_xp(me);
  update private.game_sessions set abandoned = true
  where host = me and finished_at is null and not abandoned;
  insert into private.game_sessions (host, season, game, room, started_at)
  values (me, s, p_game, p_room, case when p_room then null else now() end)
  returning game_sessions.id into id;
  insert into private.session_seats (session, account) values (id, me);
  return id;
end;
$$;

-- Join a room's lobby. Only before the start, at most 16 seats, an account counts once.
create function public.session_join(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  gs private.game_sessions;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into gs from private.game_sessions where id = p_session for update;
  if not found or not gs.room or gs.abandoned then raise exception 'no such room' using errcode = 'P0002'; end if;
  if gs.started_at is not null then raise exception 'already started' using errcode = '55000'; end if;
  if (select count(*) from private.session_seats where session = p_session) >= 16 then
    raise exception 'room full' using errcode = '54000';
  end if;
  insert into private.session_seats (session, account) values (p_session, me) on conflict do nothing;
end;
$$;

-- The host starts the room: from now on nobody can join.
create function public.session_begin(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.game_sessions set started_at = now()
  where id = p_session and host = auth.uid() and room and started_at is null and not abandoned;
  if not found then raise exception 'not your lobby' using errcode = 'P0002'; end if;
end;
$$;

-- Report the end of a session from this phone. Returns the game XP granted (0 for a repeat call).
-- p_completed: the game reached its end. p_winner: rooms, who won (checked against the others'
-- reports). p_solved: one-phone puzzle games, the deck was solved.
create function public.session_finish(p_session uuid, p_completed boolean, p_winner uuid default null, p_solved boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  gs private.game_sessions;
  g private.season_games;
  r private.season_rules;
  secs numeric;
  factor numeric;
  xp numeric;
  got int;
  real uuid[];
  lobby int;
  top uuid;
  votes int;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into gs from private.game_sessions where id = p_session;
  if not found or gs.started_at is null or gs.abandoned then raise exception 'no such session' using errcode = 'P0002'; end if;
  perform private.lock_xp(me);
  update private.session_seats set finished_at = now(), completed = p_completed, winner = p_winner
  where session = p_session and account = me and finished_at is null;
  -- Not a seat, or already reported: nothing more.
  if not found then return 0; end if;
  update private.game_sessions set finished_at = coalesce(finished_at, now()) where id = p_session;
  -- The season may have ended while the game ran: no XP after the end.
  if not exists (select 1 from public.seasons where id = gs.season and now() < ends_at) then return 0; end if;
  if not p_completed then return 0; end if;

  select * into g from private.season_games where season = gs.season and game = gs.game;
  select * into r from private.season_rules where season = gs.season;
  secs := extract(epoch from now() - gs.started_at);
  -- Under the floor: no real game fits in that time, so it earns nothing and counts for nothing.
  if secs < g.floor_s then return 0; end if;
  factor := case when secs >= g.full_s then 1 else 0.5 + 0.5 * (secs - g.floor_s) / (g.full_s - g.floor_s) end;
  xp := g.base * factor;
  if g.win = 'solved' and p_solved then xp := xp * (1 + r.win_bonus); end if;
  -- The same game again and again on one game day earns less from the nth time on.
  if (select count(*) from private.xp_ledger
      where owner = me and season = gs.season and kind = 'game' and game = gs.game
        and game_day = private.game_day(now())) >= r.repeat_from - 1 then
    xp := xp * r.repeat_factor;
  end if;
  got := private.grant_capped(me, gs.season, 'game:' || p_session::text, 'game', gs.game, round(xp)::int);

  -- Room win: more than half of the room's eligible accounts (old enough, enough history, in the
  -- lobby before the start; at least 3) report the same winner, and the winner and every counted
  -- report come from real participants. Counted against the whole lobby, not the reports so far,
  -- so early reports can't decide it. Checked on every report; paid once (win:<session>).
  if gs.room and g.win = 'room' then
    real := array(select private.real_participants(p_session));
    select count(*) into lobby from private.session_seats st join auth.users u on u.id = st.account
    where st.session = p_session and st.joined_at <= gs.started_at
      and gs.started_at - u.created_at >= r.min_account_age
      and private.verified_games(st.account, gs.started_at) >= r.min_prior_games;
    select st.winner, count(*) into top, votes from private.session_seats st
    where st.session = p_session and st.account = any (real) and st.winner is not null
    group by st.winner order by count(*) desc limit 1;
    if top is not null and top = any (real) and lobby >= 3 and votes * 2 > lobby then
      if top <> me then perform private.lock_xp(top); end if;
      -- The bonus on the game's XP (economy.ts: base × time × (1 + bonus)), timed by the first report.
      secs := extract(epoch from coalesce(gs.finished_at, now()) - gs.started_at);
      factor := case when secs >= g.full_s then 1 else 0.5 + 0.5 * greatest(0, secs - g.floor_s) / (g.full_s - g.floor_s) end;
      perform private.grant_capped(top, gs.season, 'win:' || p_session::text, 'win', gs.game,
        round(g.base * factor * r.win_bonus)::int);
    end if;
  end if;
  return got;
end;
$$;

-- Pay an achievement once per account. Called by the server's evaluator, never by a phone.
create function private.achievement_award(p_owner uuid, p_achievement text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  s text;
begin
  select id into s from public.seasons where now() >= starts_at and now() < ends_at order by starts_at desc limit 1;
  insert into private.achievement_unlocks (owner, achievement) values (p_owner, p_achievement)
  on conflict do nothing;
  if not found then return false; end if;
  if s is not null then
    insert into private.xp_ledger (owner, season, source, kind, xp, game_day)
    select p_owner, s, 'ach:' || p_achievement, 'achievement', a.xp, private.game_day(now())
    from private.achievements a where a.id = p_achievement
    on conflict (owner, source) do nothing;
  end if;
  return true;
end;
$$;

-- The signed-in account's season XP: game XP plus achievement XP released from the bank, at most
-- achievement_release per game day on which the account played.
create function public.season_xp()
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s text;
  rel int;
  games int;
  bank int := 0;
  released int := 0;
  d record;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select id into s from public.seasons where now() >= starts_at and now() < ends_at order by starts_at desc limit 1;
  if s is null then return null; end if;
  select achievement_release into rel from private.season_rules where season = s;
  select coalesce(sum(xp), 0) into games from private.xp_ledger where owner = me and season = s and kind in ('game', 'win');
  for d in
    select day, (select coalesce(sum(xp), 0) from private.xp_ledger a
                 where a.owner = me and a.season = s and a.kind = 'achievement' and a.game_day = day) as earned
    from (select distinct game_day as day from private.xp_ledger
          where owner = me and season = s and kind = 'game'
          union select distinct game_day from private.xp_ledger
          where owner = me and season = s and kind = 'achievement') days
    order by day
  loop
    bank := bank + d.earned;
    -- Only game days release (an unlock lands in the bank on its day; playing releases it).
    if exists (select 1 from private.xp_ledger where owner = me and season = s and kind = 'game' and game_day = d.day) then
      released := released + least(bank, rel);
      bank := bank - least(bank, rel);
    end if;
  end loop;
  return games + released;
end;
$$;

revoke all on table private.season_rules, private.season_games, private.achievements, private.game_sessions,
  private.session_seats, private.xp_ledger, private.achievement_unlocks from public, anon, authenticated;
revoke all on function private.game_day(timestamptz), private.lock_xp(uuid),
  private.grant_capped(uuid, text, text, text, text, int), private.verified_games(uuid, timestamptz),
  private.real_participants(uuid), private.achievement_award(uuid, text) from public, anon, authenticated;
revoke all on function public.session_open(text, boolean), public.session_join(uuid), public.session_begin(uuid),
  public.session_finish(uuid, boolean, uuid, boolean), public.season_xp() from public, anon;
grant execute on function public.session_open(text, boolean), public.session_join(uuid), public.session_begin(uuid),
  public.session_finish(uuid, boolean, uuid, boolean), public.season_xp() to authenticated;
