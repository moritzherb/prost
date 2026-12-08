-- PROPOSAL ONLY: not a migration, not applied anywhere. Reviewed together with
-- docs/SEASON_ECONOMY_PROPOSAL.md, parts 4 and 5.
--
-- What it shows: game XP computed by the server from server time, one ledger row per source
-- (unique (owner, source)), achievements paid once per account, room wins counted only between
-- real participants, and the season's pacing (daily cap, weekly limit, weekly achievement release)
-- applied when XP is read, so that no write ever has to lock another user.
--
-- No values are fixed here. private.season_rules, private.season_games and private.achievements are
-- filled per season once a model (A, B or C) is approved; the tests fill them with model A.
--
-- Not covered yet (see the doc): evaluating each achievement's condition from the ledger, the
-- per-achievement verification tiers (economy proposal, "Verification tiers"), the app side (end
-- screens opening sessions), and moving season_claim onto private.season_progress.
-- Depends on: 20261103000000_init.sql … 20261209000000_hub_hardening.sql (public.seasons, private).

-- One row per season: the approved model's numbers.
create table private.season_rules (
  season text primary key references public.seasons (id) on delete cascade,
  daily_cap int not null check (daily_cap > 0),
  weekly_limit int not null check (weekly_limit > 0),
  achievement_weekly int not null check (achievement_weekly > 0),
  repeat_from int not null check (repeat_from > 1),
  repeat_factor numeric not null check (repeat_factor > 0 and repeat_factor <= 1),
  win_bonus numeric not null check (win_bonus >= 0 and win_bonus <= 1),
  min_account_age interval not null default interval '7 days',
  min_prior_games int not null default 5 check (min_prior_games >= 0),
  check (achievement_weekly <= weekly_limit)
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
  -- The first finish report (server time).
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
-- One open seat per account: opening or joining another session closes it.
create index session_seats_open on private.session_seats (account) where finished_at is null;

-- Every XP grant, as earned (before the caps: they are applied when reading, see season_progress).
-- unique (owner, source): a retry, a replay or a second phone can't pay twice.
create table private.xp_ledger (
  owner uuid not null,
  season text not null references public.seasons (id) on delete cascade,
  source text not null check (source ~ '^(game|win|ach|carry):[a-z0-9-]{1,64}$'),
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
-- so time zones and daylight saving change nothing (economy.ts, gameDay). Season weeks count in
-- whole game days from the season's first game day.
create function private.game_day(t timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$ select ((t at time zone 'UTC') - interval '10 hours')::date $$;

-- Serializes one account's own writes (the repeat rule reads its earlier rows). Never taken for
-- another account, so two finishes can't wait on each other in a cycle.
create function private.lock_xp(p_owner uuid)
returns void
language sql
set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('prost:season-xp:' || p_owner::text, 0)) $$;

-- Verified games an account had before a moment (rows written for games that passed the floor).
create function private.verified_games(p_owner uuid, p_before timestamptz)
returns int
language sql
stable
set search_path = ''
as $$ select count(*)::int from private.xp_ledger where owner = p_owner and kind = 'game' and created_at < p_before $$;

-- An account the room counts ("established" tier): old enough, with enough earlier verified games.
create function private.established(p_account uuid, p_session uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from private.game_sessions gs
    join private.season_rules r on r.season = gs.season
    join auth.users u on u.id = p_account
    where gs.id = p_session
      and gs.started_at - u.created_at >= r.min_account_age
      and private.verified_games(p_account, gs.started_at) >= r.min_prior_games
  )
$$;

-- The real participants of a room session: established accounts, in the lobby before the start,
-- finished with a completed report no sooner than the game's floor (achievementsProposal.ts,
-- verifiedParticipants).
create function private.real_participants(p_session uuid)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select st.account
  from private.session_seats st
  join private.game_sessions gs on gs.id = st.session
  join private.season_games g on g.season = gs.season and g.game = gs.game
  where st.session = p_session
    and gs.started_at is not null
    and st.joined_at <= gs.started_at
    and st.finished_at is not null and st.completed
    and st.finished_at - gs.started_at >= make_interval(secs => g.floor_s)
    and private.established(st.account, p_session)
$$;

-- Season XP of one account, as the season counts it: per game day at most daily_cap of game and
-- win XP; per season week at most weekly_limit of everything. In each week with a verified game,
-- achievement XP from the bank goes first (at most achievement_weekly), games fill the rest.
-- Computed from the ledger on every read, so concurrent writes can't overshoot a cap.
create function private.season_progress(p_owner uuid, p_season text)
returns table (game_xp int, achievement_xp int, bank int)
language plpgsql
stable
set search_path = ''
as $$
declare
  r private.season_rules;
  first_day date;
  w record;
  earned int;
  given int := 0;
  rel int;
begin
  select * into r from private.season_rules where season = p_season;
  select private.game_day(starts_at) into first_day from public.seasons where id = p_season;
  game_xp := 0;
  achievement_xp := 0;
  for w in
    select (x.game_day - first_day) / 7 as week, sum(x.day_xp)::int as games
    from (
      select l.game_day, least(r.daily_cap, sum(l.xp)) as day_xp
      from private.xp_ledger l
      where l.owner = p_owner and l.season = p_season and l.kind in ('game', 'win')
      group by l.game_day
    ) x
    group by 1
    order by 1
  loop
    select coalesce(sum(xp), 0) into earned from private.xp_ledger
    where owner = p_owner and season = p_season and kind = 'achievement' and game_day < first_day + (w.week + 1) * 7;
    rel := least(earned - given, r.achievement_weekly);
    given := given + rel;
    achievement_xp := achievement_xp + rel;
    game_xp := game_xp + least(w.games, r.weekly_limit - rel);
  end loop;
  select coalesce(sum(xp), 0) into earned from private.xp_ledger
  where owner = p_owner and season = p_season and kind = 'achievement';
  bank := earned - given;
  return next;
end;
$$;

-- Ends the account's open seats (another game started on this account: sessions never overlap).
create function private.leave_open_seats(p_account uuid, p_keep uuid)
returns void
language sql
set search_path = ''
as $$
  update private.session_seats set finished_at = now(), completed = false
  where account = p_account and finished_at is null and session is distinct from p_keep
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
  -- More than anyone plays in a day: a script.
  if (select count(*) from private.game_sessions where host = me and opened_at > now() - interval '1 day') >= 100 then
    raise exception 'too many sessions' using errcode = '54000';
  end if;
  update private.game_sessions set abandoned = true
  where host = me and finished_at is null and not abandoned;
  perform private.leave_open_seats(me, null);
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
  perform private.leave_open_seats(me, p_session);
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

-- Room win: more than half of the room's established accounts (in the lobby before the start; at
-- least 3) name the same winner, and the winner and every counted report come from real
-- participants. p_final (session_settle, 30 minutes after the first report): accounts that never
-- reported no longer count, so a seat that joins and goes quiet can't block the win for good.
-- Paid once (win:<session>), without touching the winner's lock.
create function private.settle_win(p_session uuid, p_final boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  gs private.game_sessions;
  g private.season_games;
  r private.season_rules;
  real uuid[];
  lobby int;
  top uuid;
  votes int;
  secs numeric;
  factor numeric;
begin
  select * into gs from private.game_sessions where id = p_session;
  select * into g from private.season_games where season = gs.season and game = gs.game;
  select * into r from private.season_rules where season = gs.season;
  if not gs.room or g.win <> 'room' or gs.started_at is null or gs.finished_at is null then return; end if;
  real := array(select private.real_participants(p_session));
  select count(*) into lobby from private.session_seats st
  where st.session = p_session and st.joined_at <= gs.started_at
    and private.established(st.account, p_session)
    and (not p_final or st.finished_at is not null);
  select st.winner, count(*) into top, votes from private.session_seats st
  where st.session = p_session and st.account = any (real) and st.winner is not null
  group by st.winner order by count(*) desc limit 1;
  if top is null or not (top = any (real)) or lobby < 3 or votes * 2 <= lobby then return; end if;
  -- The bonus on the game's XP (economy.ts: base × time × (1 + bonus)), timed by the first report.
  secs := extract(epoch from gs.finished_at - gs.started_at);
  factor := case when secs >= g.full_s then 1 else 0.5 + 0.5 * greatest(0, secs - g.floor_s) / (g.full_s - g.floor_s) end;
  insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day)
  values (top, gs.season, 'win:' || p_session::text, 'win', gs.game, round(g.base * factor * r.win_bonus)::int, private.game_day(gs.finished_at))
  on conflict (owner, source) do nothing;
end;
$$;

-- Report the end of a session from this phone. Returns the game's XP as earned (0 for a repeat
-- call); the caps are applied when reading (season_progress).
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
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into gs from private.game_sessions where id = p_session;
  if not found or gs.started_at is null or gs.abandoned then raise exception 'no such session' using errcode = 'P0002'; end if;
  perform private.lock_xp(me);
  update private.session_seats set finished_at = now(), completed = p_completed, winner = p_winner
  where session = p_session and account = me and finished_at is null;
  -- Not a seat, already reported, or left for another game: nothing more.
  if not found then return 0; end if;
  update private.game_sessions set finished_at = coalesce(finished_at, now()) where id = p_session
  returning * into gs;
  -- The season may have ended while the game ran: no XP after the end.
  if not exists (select 1 from public.seasons where id = gs.season and now() < ends_at) then return 0; end if;
  -- This report may complete the majority for a room win.
  perform private.settle_win(p_session, false);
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
  insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day)
  values (me, gs.season, 'game:' || p_session::text, 'game', gs.game, round(xp)::int, private.game_day(now()))
  on conflict (owner, source) do nothing;
  if not found then return 0; end if;
  return round(xp)::int;
end;
$$;

-- Settle a room's win once the quiet seats had 30 minutes after the first report. Any seat may call.
create function public.session_settle(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  gs private.game_sessions;
begin
  select * into gs from private.game_sessions where id = p_session;
  if not found or not exists (select 1 from private.session_seats where session = p_session and account = auth.uid()) then
    raise exception 'no such session' using errcode = 'P0002';
  end if;
  if gs.finished_at is null or now() < gs.finished_at + interval '30 minutes' then
    raise exception 'not yet' using errcode = '55000';
  end if;
  perform private.settle_win(p_session, true);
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
  -- Unlocked between seasons: the unlock is kept, its XP waits for the next season's carry-over.
  if s is not null then
    insert into private.xp_ledger (owner, season, source, kind, xp, game_day)
    select p_owner, s, 'ach:' || p_achievement, 'achievement', a.xp, private.game_day(now())
    from private.achievements a where a.id = p_achievement
    on conflict (owner, source) do nothing;
  end if;
  return true;
end;
$$;

-- After a season ends: every account's unreleased achievement XP moves into the next season's
-- bank, where the same weekly release applies. Nothing is discarded. Idempotent per account.
create function private.carry_over(p_from text, p_to text)
returns int
language plpgsql
set search_path = ''
as $$
declare
  o uuid;
  left_over int;
  moved int := 0;
  first_day date;
begin
  if exists (select 1 from public.seasons where id = p_from and ends_at > now()) then
    raise exception 'season still running' using errcode = '55000';
  end if;
  select private.game_day(starts_at) into first_day from public.seasons where id = p_to;
  if first_day is null then raise exception 'no such season' using errcode = 'P0002'; end if;
  for o in select distinct owner from private.xp_ledger where season = p_from and kind = 'achievement' loop
    select p.bank into left_over from private.season_progress(o, p_from) p;
    if left_over > 0 then
      insert into private.xp_ledger (owner, season, source, kind, xp, game_day)
      values (o, p_to, 'carry:' || p_from, 'achievement', left_over, first_day)
      on conflict (owner, source) do nothing;
      if found then moved := moved + 1; end if;
    end if;
  end loop;
  return moved;
end;
$$;

-- The signed-in account's season XP (what levels and claims read).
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
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select id into s from public.seasons where now() >= starts_at and now() < ends_at order by starts_at desc limit 1;
  if s is null then return null; end if;
  return (select p.game_xp + p.achievement_xp from private.season_progress(me, s) p);
end;
$$;

revoke all on table private.season_rules, private.season_games, private.achievements, private.game_sessions,
  private.session_seats, private.xp_ledger, private.achievement_unlocks from public, anon, authenticated;
revoke all on function private.game_day(timestamptz), private.lock_xp(uuid), private.verified_games(uuid, timestamptz),
  private.established(uuid, uuid), private.real_participants(uuid), private.season_progress(uuid, text),
  private.leave_open_seats(uuid, uuid), private.settle_win(uuid, boolean), private.achievement_award(uuid, text),
  private.carry_over(text, text) from public, anon, authenticated;
revoke all on function public.session_open(text, boolean), public.session_join(uuid), public.session_begin(uuid),
  public.session_finish(uuid, boolean, uuid, boolean), public.session_settle(uuid), public.season_xp() from public, anon;
grant execute on function public.session_open(text, boolean), public.session_join(uuid), public.session_begin(uuid),
  public.session_finish(uuid, boolean, uuid, boolean), public.session_settle(uuid), public.season_xp() to authenticated;
