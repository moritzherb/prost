-- Verified game sessions: the season's XP, the achievement bank and the achievements, all decided
-- by the server (docs/SEASON_ECONOMY_PROPOSAL.md, parts 3, 4 and 6; model A approved).
--
--   * A game earns XP only through a session the server opened and closed itself: server clock,
--     the game's minimum length, a normal end. The phone's own XP, timestamps and counts are never
--     read. The old flat path (xp_game, xp_events, seasons.xp_per_game) is removed.
--   * The ledger keeps raw XP; private.season_progress applies the daily cap, the weekly limit and
--     the weekly achievement release when reading, so no write can race a cap and no function
--     ever locks another account. One account's own writes are serialized (private.lock_xp).
--   * Season weeks start on each player's first verified game day of the season (10:00 UTC
--     game days). Achievement XP sits in an account-wide bank: up to achievement_weekly a week is
--     released, first, inside weekly_limit, in weeks with a verified game. What is left at a
--     season's end stays in the bank for the next season: nothing is discarded.
--   * Achievements are evaluated here from verified plays, never from the phone. Each pays once.
--     The three "strong" ones need an Apple or Google identity linked to the account
--     (auth.identities); the app has no linking yet, so they stay locked.
--   * Season rewards are owned through claims and become season_item:<season>:<item> on the
--     phone. Premium never covers them (private.has_entitlement only covers item:).
--
-- Inactive until the owner adds a seasons row *and* its private.season_rules row (defaults are
-- model A). Without both, sessions still count for achievements, and no season XP is earned.
-- Rollback: supabase/rollbacks/20261210000000_verified_sessions_down.sql.

/* ---------- The old client-reported XP goes ---------- */

drop function public.xp_game(text);
drop table public.xp_events;
alter table public.seasons drop column xp_per_game;

/* ---------- Rules ---------- */

-- Every game: its length class, categories and the time a real game takes (economy.ts,
-- GAME_PROFILES; supabase/tests/verifiedSessions.test.ts checks the two agree).
create table private.games (
  id text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  length text not null check (length in ('short', 'medium', 'long', 'session')),
  categories text[] not null check (cardinality(categories) > 0),
  floor_s int not null check (floor_s > 0),
  full_s int not null check (full_s > floor_s),
  win text not null check (win in ('room', 'solved', 'none')),
  -- "Completionist" asks only for games that have been in the app for 30 days.
  added_at timestamptz not null default now()
);
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('accordion', 'short', '{cards,quick}', 120, 300, 'solved'),
  ('beat-the-deck', 'short', '{cards,quick}', 120, 300, 'solved'),
  ('number-flip', 'short', '{dice,quick}', 120, 300, 'none'),
  ('speed', 'short', '{cards,quick}', 120, 240, 'room'),
  ('horse-race', 'short', '{cards,party,quick}', 120, 300, 'none'),
  ('rat-screw', 'medium', '{cards,quick}', 240, 600, 'room'),
  ('mega-ttt', 'medium', '{quick}', 180, 480, 'none'),
  ('maexchen', 'medium', '{dice,party,pregame}', 240, 600, 'none'),
  ('schweinerei', 'medium', '{dice,party,quick}', 300, 720, 'none'),
  ('trash', 'medium', '{cards,quick}', 300, 720, 'room'),
  ('palace', 'medium', '{cards,party}', 300, 720, 'room'),
  ('hose-runter', 'medium', '{cards,party}', 300, 720, 'room'),
  ('color-clash', 'medium', '{cards,party}', 300, 720, 'room'),
  ('arschloch', 'medium', '{cards,party}', 300, 720, 'room'),
  ('bus-driver', 'medium', '{cards,party,pregame}', 240, 600, 'none'),
  ('kings-cup', 'medium', '{cards,party,pregame}', 300, 720, 'none'),
  ('klatschen', 'medium', '{cards,party,pregame}', 240, 600, 'none'),
  ('fuck-the-dealer', 'medium', '{cards,party,pregame}', 300, 720, 'none'),
  ('princess-treatment', 'session', '{party,pregame,quick}', 300, 900, 'none'),
  ('who-drinks', 'session', '{party,pregame,quick}', 300, 900, 'none'),
  ('ten-but', 'session', '{party,pregame,quick}', 300, 900, 'none'),
  ('pub-quiz', 'long', '{party,teams}', 480, 900, 'room'),
  ('five-thousand', 'long', '{dice,pregame}', 480, 1200, 'room'),
  ('president', 'long', '{cards,party}', 480, 1200, 'room'),
  ('vierer', 'long', '{cards}', 600, 1500, 'room'),
  ('spellbound', 'long', '{cards}', 600, 1500, 'room'),
  ('party', 'long', '{dice,party}', 600, 1500, 'none');

-- One row per season makes it earn XP. The defaults are model A (economy.ts, MODELS[0]).
create table private.season_rules (
  season text primary key references public.seasons (id) on delete cascade,
  base_short int not null default 60 check (base_short > 0),
  base_medium int not null default 100 check (base_medium > 0),
  base_long int not null default 150 check (base_long > 0),
  base_session int not null default 80 check (base_session > 0),
  win_bonus numeric not null default 0.25 check (win_bonus between 0 and 1),
  solved_bonus numeric not null default 0.25 check (solved_bonus between 0 and 1),
  repeat_from int not null default 7 check (repeat_from > 1),
  repeat_factor numeric not null default 0.5 check (repeat_factor > 0 and repeat_factor <= 1),
  daily_cap int not null default 1000 check (daily_cap > 0),
  weekly_limit int not null default 1800 check (weekly_limit > 0),
  achievement_weekly int not null default 600 check (achievement_weekly >= 0),
  check (achievement_weekly <= weekly_limit)
);

-- The catalog (achievementsProposal.ts): XP by rarity in model A, and the verification tier.
create table private.achievements (
  id text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  rarity text not null check (rarity in ('common', 'rare', 'legendary')),
  xp int not null check (xp between 1 and 1000),
  tier text not null check (tier in ('solo', 'room', 'established', 'strong'))
);
insert into private.achievements (id, rarity, xp, tier) values
  ('first-game', 'common', 75, 'solo'),
  ('games-10', 'common', 75, 'solo'),
  ('tried-5', 'common', 75, 'solo'),
  ('night-3', 'common', 75, 'solo'),
  ('categories-3', 'common', 75, 'solo'),
  ('long-5', 'common', 75, 'solo'),
  ('room-first', 'common', 75, 'room'),
  ('friend-game', 'common', 75, 'room'),
  ('win-1', 'common', 75, 'room'),
  ('solved-1', 'common', 75, 'solo'),
  ('games-50', 'rare', 200, 'solo'),
  ('games-100', 'rare', 200, 'solo'),
  ('tried-15', 'rare', 200, 'solo'),
  ('nights-10', 'rare', 200, 'solo'),
  ('weeks-4', 'rare', 200, 'solo'),
  ('categories-all', 'rare', 200, 'solo'),
  ('long-25', 'rare', 200, 'solo'),
  ('wins-10', 'rare', 200, 'established'),
  ('crew-6', 'rare', 200, 'established'),
  ('friends-5', 'rare', 200, 'established'),
  ('tried-all', 'legendary', 500, 'solo'),
  ('games-250', 'legendary', 500, 'solo'),
  ('weeks-12', 'legendary', 500, 'solo'),
  ('big-crew', 'legendary', 500, 'strong'),
  ('wins-50', 'legendary', 500, 'strong'),
  ('people-25', 'legendary', 500, 'strong');

/* ---------- Sessions ---------- */

create table private.game_sessions (
  id uuid primary key default gen_random_uuid(),
  host uuid not null,
  game text not null references private.games (id),
  -- The season running (with rules) when it opened; null: none, the game counts for achievements only.
  season text references public.seasons (id) on delete set null,
  room boolean not null,
  opened_at timestamptz not null default now(),
  -- Server time: at open for one phone, the host's "start" for a room.
  started_at timestamptz,
  -- The first finish report.
  finished_at timestamptz,
  abandoned boolean not null default false
);
create index game_sessions_host on private.game_sessions (host, opened_at);

-- A seat is a signed-in account, never a crew name typed into one phone.
create table private.session_seats (
  session uuid not null references private.game_sessions (id) on delete cascade,
  account uuid not null,
  joined_at timestamptz not null default now(),
  finished_at timestamptz,
  completed boolean,
  winner uuid,
  primary key (session, account)
);
create index session_seats_open on private.session_seats (account) where finished_at is null;

-- A verified game: a seat that reported a normal end no sooner than the game's minimum length.
-- What every achievement and every "established" check counts.
create table private.plays (
  owner uuid not null,
  session uuid not null references private.game_sessions (id) on delete cascade,
  game text not null,
  room boolean not null,
  -- Reached the game's full length.
  full_length boolean not null,
  solved boolean not null,
  game_day date not null,
  at timestamptz not null default now(),
  primary key (owner, session)
);
create index plays_owner_day on private.plays (owner, game_day);

-- A settled room win (majority of the established lobby), once per session.
create table private.wins (
  session uuid primary key references private.game_sessions (id) on delete cascade,
  winner uuid not null,
  game_day date not null,
  at timestamptz not null default now()
);
create index wins_winner on private.wins (winner);

-- Every XP grant as earned, before the caps. unique (owner, source): a retry, replay or second
-- phone can't pay twice. Achievement XP belongs to the account (season null): that is the bank.
create table private.xp_ledger (
  owner uuid not null,
  season text references public.seasons (id) on delete cascade,
  source text not null check (source ~ '^(game|win|ach):[a-z0-9-]{1,64}$'),
  kind text not null check (kind in ('game', 'win', 'achievement')),
  game text,
  xp int not null check (xp >= 0),
  game_day date not null,
  created_at timestamptz not null default now(),
  unique (owner, source),
  check ((kind = 'achievement') = (season is null))
);
create index xp_ledger_season on private.xp_ledger (owner, season, game_day);

create table private.achievement_unlocks (
  owner uuid not null,
  achievement text not null references private.achievements (id),
  unlocked_at timestamptz not null default now(),
  primary key (owner, achievement)
);

/* ---------- Helpers ---------- */

-- The game day: 10:00 UTC to 10:00 UTC, by the server's clock (economy.ts, gameDay).
create function private.game_day(t timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$ select ((t at time zone 'UTC') - interval '10 hours')::date $$;

-- Serializes one account's own writes (the repeat rule reads its earlier plays). Never taken for
-- another account, so two finishes can't wait on each other in a cycle.
create function private.lock_xp(p_owner uuid)
returns void
language sql
set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('prost:season-xp:' || p_owner::text, 0)) $$;

-- The running season that earns XP: dates now, and its rules row.
create function private.current_season()
returns text
language sql
stable
set search_path = ''
as $$
  select s.id from public.seasons s join private.season_rules r on r.season = s.id
  where now() >= s.starts_at and now() < s.ends_at
  order by s.starts_at desc limit 1
$$;

-- Linked to Sign in with Apple or Google (Supabase identity linking). The app can't link yet.
create function private.linked(p_account uuid)
returns boolean
language sql
stable
set search_path = ''
as $$ select exists (select 1 from auth.identities i where i.user_id = p_account and i.provider in ('apple', 'google')) $$;

-- Whether an account counts for a verification tier at a moment (achievementsProposal.ts, TIERS).
create function private.qualifies(p_account uuid, p_at timestamptz, p_tier text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case p_tier
    when 'room' then true
    when 'established' then
      exists (select 1 from auth.users u where u.id = p_account and p_at - u.created_at >= interval '7 days')
      and (select count(*) from private.plays p where p.owner = p_account and p.at < p_at) >= 5
    when 'strong' then
      exists (select 1 from auth.users u where u.id = p_account and p_at - u.created_at >= interval '14 days')
      and (select count(*) from private.plays p where p.owner = p_account and p.at < p_at) >= 10
      and (select count(distinct p.game_day) from private.plays p where p.owner = p_account and p.at < p_at) >= 3
    else false
  end
$$;

-- The real participants of a room session for a tier: distinct accounts in the lobby before the
-- start, with a verified play of it (achievementsProposal.ts, verifiedParticipants).
create function private.real_participants(p_session uuid, p_tier text)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select st.account
  from private.session_seats st
  join private.game_sessions gs on gs.id = st.session
  join private.plays p on p.session = st.session and p.owner = st.account
  where st.session = p_session and gs.room and gs.started_at is not null
    and st.joined_at <= gs.started_at
    and private.qualifies(st.account, gs.started_at, p_tier)
$$;

-- Season XP of one account in one season, as the season counts it:
--   * per game day at most daily_cap of game and win XP;
--   * season weeks from the player's first game day in that season;
--   * in each week with a verified game, achievement XP from the bank first (at most
--     achievement_weekly), games fill the rest, all inside weekly_limit.
-- The bank spans seasons: earlier seasons (in start order) are replayed first, so what they
-- released is never released again and what they left is carried over. Pure function of the
-- ledger: concurrent writes can't overshoot a cap, and repeating it changes nothing.
create function private.season_progress(p_owner uuid, p_season text)
returns table (game_xp int, achievement_xp int, bank int)
language plpgsql
stable
set search_path = ''
as $$
declare
  s record;
  w record;
  first_day date;
  earned int;
  given int := 0;
  rel int;
  hit boolean := false;
begin
  for s in
    select se.id, r.daily_cap, r.weekly_limit, r.achievement_weekly
    from public.seasons se join private.season_rules r on r.season = se.id
    where se.starts_at <= (select starts_at from public.seasons where id = p_season)
    order by se.starts_at, se.id
  loop
    game_xp := 0;
    achievement_xp := 0;
    select min(l.game_day) into first_day from private.xp_ledger l
    where l.owner = p_owner and l.season = s.id and l.kind in ('game', 'win');
    if first_day is not null then
      for w in
        select (x.game_day - first_day) / 7 as week, sum(x.day_xp)::int as games
        from (
          select l.game_day, least(s.daily_cap, sum(l.xp)) as day_xp
          from private.xp_ledger l
          where l.owner = p_owner and l.season = s.id and l.kind in ('game', 'win')
          group by l.game_day
        ) x
        group by 1
        order by 1
      loop
        select coalesce(sum(xp), 0) into earned from private.xp_ledger
        where owner = p_owner and kind = 'achievement' and game_day < first_day + (w.week + 1) * 7;
        rel := greatest(0, least(earned - given, s.achievement_weekly));
        given := given + rel;
        achievement_xp := achievement_xp + rel;
        game_xp := game_xp + least(w.games, s.weekly_limit - rel);
      end loop;
    end if;
    if s.id = p_season then
      hit := true;
      exit;
    end if;
  end loop;
  if not hit then
    game_xp := 0;
    achievement_xp := 0;
  end if;
  select coalesce(sum(xp), 0) into earned from private.xp_ledger where owner = p_owner and kind = 'achievement';
  bank := earned - given;
  return next;
end;
$$;

-- Ends the account's open seats: one game at a time per account.
create function private.leave_open_seats(p_account uuid, p_keep uuid)
returns void
language sql
set search_path = ''
as $$
  update private.session_seats set finished_at = now(), completed = false
  where account = p_account and finished_at is null and session is distinct from p_keep
$$;

/* ---------- Achievements ---------- */

-- Pay an achievement once per account: the unlock row, and its XP into the bank.
create function private.achievement_award(p_owner uuid, p_achievement text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  insert into private.achievement_unlocks (owner, achievement) values (p_owner, p_achievement)
  on conflict do nothing;
  if not found then return false; end if;
  insert into private.xp_ledger (owner, season, source, kind, xp, game_day)
  select p_owner, null, 'ach:' || a.id, 'achievement', a.xp, private.game_day(now())
  from private.achievements a where a.id = p_achievement
  on conflict (owner, source) do nothing;
  return true;
end;
$$;

-- Evaluate every achievement for one account from its verified plays and room records, award the
-- ones reached, and return the counters (for progress bars). Idempotent. Room counters are only
-- worked out while their achievements are still locked (they are the expensive ones).
create function private.evaluate_achievements(p_owner uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  have text[];
  games int;
  days int;
  best_day int;
  tried int;
  cats int;
  all_cats int;
  longs int;
  streak int;
  any_solved boolean;
  all_tried boolean;
  linked boolean := private.linked(p_owner);
  room_first boolean := false;
  friend_game boolean := false;
  won int := 0;
  wins_counted int := 0;
  crew int := 0;
  friends int := 0;
  big_crew boolean := false;
  wins_strong int := 0;
  opponents int := 0;
  people int := 0;
  earned text[];
begin
  have := array(select achievement from private.achievement_unlocks where owner = p_owner);

  -- At most 15 verified games a game day count toward game counts.
  select coalesce(sum(least(n, 15)), 0)::int, count(*)::int, coalesce(max(n), 0)::int into games, days, best_day
  from (select game_day, count(*) as n from private.plays where owner = p_owner group by game_day) d;
  select count(distinct game)::int into tried from private.plays where owner = p_owner;
  select count(distinct c)::int into cats from private.plays p join private.games g on g.id = p.game, unnest(g.categories) c where p.owner = p_owner;
  select count(distinct c)::int into all_cats from private.games, unnest(categories) c;
  select count(*)::int into longs from private.plays p join private.games g on g.id = p.game where p.owner = p_owner and g.length = 'long' and p.full_length;
  any_solved := exists (select 1 from private.plays pl where pl.owner = p_owner and pl.solved);
  -- Longest run of calendar weeks (UTC game days) with at least 3 verified games each.
  select coalesce(max(n), 0)::int into streak from (
    select count(*) as n from (
      select wk - (row_number() over (order by wk))::int * 7 as grp
      from (select date_trunc('week', game_day)::date as wk from private.plays where owner = p_owner group by 1 having count(*) >= 3) a
    ) b group by grp
  ) c;
  all_tried := exists (select 1 from private.games where added_at <= now() - interval '30 days')
    and not exists (
      select 1 from private.games g where g.added_at <= now() - interval '30 days'
        and not exists (select 1 from private.plays p where p.owner = p_owner and p.game = g.id and p.full_length)
    );

  if not have @> array['room-first'] then
    room_first := exists (
      select 1 from private.plays p cross join lateral private.real_participants(p.session, 'room') x
      where p.owner = p_owner and p.room and x <> p_owner
    );
  end if;
  if not have @> array['friend-game'] then
    friend_game := exists (
      select 1 from private.plays p join private.game_sessions gs on gs.id = p.session
      cross join lateral private.real_participants(p.session, 'room') x
      where p.owner = p_owner and p.room and x <> p_owner
        and exists (select 1 from public.friendships f where f.a = least(p_owner, x) and f.b = greatest(p_owner, x) and f.created_at <= gs.started_at - interval '24 hours')
    );
  end if;
  select count(*)::int into won from private.wins where winner = p_owner;
  if not have @> array['wins-10'] then
    -- At most 3 counted wins a game day against the same group of established accounts.
    select coalesce(sum(least(3, n)), 0)::int into wins_counted from (
      select count(*) as n from (
        select w.game_day, array(select x from private.real_participants(w.session, 'established') x where x <> p_owner order by x) as grp
        from private.wins w where w.winner = p_owner
      ) q where cardinality(grp) >= 2 group by game_day, grp
    ) g;
  end if;
  if not have @> array['crew-6'] then
    select coalesce(max(n), 0)::int into crew from (
      select (select count(*) from private.real_participants(p.session, 'established') x where x <> p_owner) + 1 as n
      from private.plays p where p.owner = p_owner and p.room
    ) c;
  end if;
  if not have @> array['friends-5'] then
    select count(distinct x)::int into friends
    from private.plays p join private.game_sessions gs on gs.id = p.session
    cross join lateral private.real_participants(p.session, 'established') x
    where p.owner = p_owner and p.room and x <> p_owner
      and exists (select 1 from public.friendships f where f.a = least(p_owner, x) and f.b = greatest(p_owner, x) and f.created_at <= gs.started_at - interval '7 days');
  end if;

  -- Strong tier: only for an account linked to Apple or Google.
  if linked then
    if not have @> array['big-crew'] then
      big_crew := exists (
        select 1 from private.plays p where p.owner = p_owner and p.room and p.full_length
          and (select count(*) from private.real_participants(p.session, 'strong') x where x <> p_owner) >= 7
      );
    end if;
    if not have @> array['wins-50'] then
      -- At most 3 a game day and 10 in all per group of strong opponents; at least 8 different ones.
      with q as (
        select w.game_day, array(select x from private.real_participants(w.session, 'strong') x where x <> p_owner order by x) as grp
        from private.wins w where w.winner = p_owner
      ), valid as (select * from q where cardinality(grp) >= 2),
      per_day as (select grp, least(3, count(*)) as n from valid group by game_day, grp),
      per_group as (select least(10, sum(n)) as n from per_day group by grp)
      select coalesce((select sum(n) from per_group), 0)::int, (select count(distinct o) from valid, unnest(grp) o)::int
      into wins_strong, opponents;
    end if;
    if not have @> array['people-25'] then
      -- Strong co-players, at most 8 new ones counted a game day.
      with met as (
        select x, min(p.game_day) as d from private.plays p cross join lateral private.real_participants(p.session, 'strong') x
        where p.owner = p_owner and p.room and x <> p_owner group by x
      )
      select coalesce(sum(least(8, n)), 0)::int into people from (select count(*) as n from met group by d) z;
    end if;
  end if;

  earned := array_remove(array[
    case when games >= 1 then 'first-game' end,
    case when games >= 10 then 'games-10' end,
    case when games >= 50 then 'games-50' end,
    case when games >= 100 then 'games-100' end,
    case when games >= 250 and days >= 17 then 'games-250' end,
    case when tried >= 5 then 'tried-5' end,
    case when tried >= 15 then 'tried-15' end,
    case when all_tried then 'tried-all' end,
    case when best_day >= 3 then 'night-3' end,
    case when days >= 10 then 'nights-10' end,
    case when cats >= 3 then 'categories-3' end,
    case when cats >= all_cats then 'categories-all' end,
    case when longs >= 5 then 'long-5' end,
    case when longs >= 25 then 'long-25' end,
    case when any_solved then 'solved-1' end,
    case when streak >= 4 then 'weeks-4' end,
    case when streak >= 12 then 'weeks-12' end,
    case when room_first then 'room-first' end,
    case when friend_game then 'friend-game' end,
    case when won >= 1 then 'win-1' end,
    case when wins_counted >= 10 then 'wins-10' end,
    case when crew >= 6 then 'crew-6' end,
    case when friends >= 5 then 'friends-5' end,
    case when big_crew then 'big-crew' end,
    case when wins_strong >= 50 and opponents >= 8 then 'wins-50' end,
    case when people >= 25 then 'people-25' end
  ], null);
  perform private.achievement_award(p_owner, a) from unnest(earned) a where not (a = any (have));

  return jsonb_build_object(
    'unlocked', (select coalesce(jsonb_agg(achievement order by unlocked_at), '[]'::jsonb) from private.achievement_unlocks where owner = p_owner),
    'linked', linked,
    'stats', jsonb_build_object(
      'games', games, 'days', days, 'best_day', best_day, 'tried', tried, 'categories', cats, 'all_categories', all_cats,
      'long', longs, 'weeks', streak, 'wins', won, 'wins_counted', wins_counted, 'crew', crew, 'friends', friends,
      'wins_strong', wins_strong, 'opponents', opponents, 'people', people
    )
  );
end;
$$;

/* ---------- Sessions: the phone's calls ---------- */

-- Open a session. One phone: it starts now. Room: a lobby until the host starts it. An earlier
-- open session of this account is abandoned, its other seats end. At most 100 opens a day.
create function public.session_open(p_game text, p_room boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  id uuid;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not exists (select 1 from private.games where games.id = p_game) then
    raise exception 'unknown game' using errcode = '22023';
  end if;
  perform private.lock_xp(me);
  if (select count(*) from private.game_sessions where host = me and opened_at > now() - interval '1 day') >= 100 then
    raise exception 'too many sessions' using errcode = '54000';
  end if;
  update private.game_sessions set abandoned = true where host = me and finished_at is null and not abandoned;
  perform private.leave_open_seats(me, null);
  insert into private.game_sessions (host, game, season, room, started_at)
  values (me, p_game, private.current_season(), coalesce(p_room, false), case when coalesce(p_room, false) then null else now() end)
  returning game_sessions.id into id;
  insert into private.session_seats (session, account) values (id, me);
  return id;
end;
$$;

-- Join a room's lobby: only before the start, at most 16 seats, an account counts once.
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

-- A game's XP for its length class and the time it ran (economy.ts, gameXp: base × time factor).
create function private.game_xp(p_game text, p_season text, p_secs numeric)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case g.length when 'short' then r.base_short when 'medium' then r.base_medium when 'long' then r.base_long else r.base_session end
    * case when p_secs < g.floor_s then 0
           when p_secs >= g.full_s then 1
           else 0.5 + 0.5 * (p_secs - g.floor_s) / (g.full_s - g.floor_s) end
  from private.games g, private.season_rules r
  where g.id = p_game and r.season = p_season
$$;

-- Room win: more than half of the lobby's established accounts (at least 3) name the same winner,
-- who is a real participant. p_final (session_settle): seats that never reported no longer count.
-- Paid once (private.wins, win:<session>), without touching the winner's lock.
create function private.settle_win(p_session uuid, p_final boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  gs private.game_sessions;
  real uuid[];
  lobby int;
  top uuid;
  votes int;
begin
  select * into gs from private.game_sessions where id = p_session;
  if not gs.room or gs.started_at is null or gs.finished_at is null
     or (select win from private.games where id = gs.game) <> 'room' then
    return;
  end if;
  real := array(select private.real_participants(p_session, 'established'));
  select count(*) into lobby from private.session_seats st
  where st.session = p_session and st.joined_at <= gs.started_at
    and private.qualifies(st.account, gs.started_at, 'established')
    and (not p_final or st.finished_at is not null);
  select st.winner, count(*) into top, votes from private.session_seats st
  where st.session = p_session and st.account = any (real) and st.winner is not null
  group by st.winner order by count(*) desc, st.winner limit 1;
  if top is null or not (top = any (real)) or lobby < 3 or votes * 2 <= lobby then return; end if;
  insert into private.wins (session, winner, game_day) values (p_session, top, private.game_day(gs.finished_at))
  on conflict do nothing;
  if not found then return; end if;
  -- The bonus on the game's XP, in the season it was played in, while that season runs.
  if gs.season is not null and exists (select 1 from public.seasons where id = gs.season and now() < ends_at) then
    insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day)
    select top, gs.season, 'win:' || p_session::text, 'win', gs.game,
      round(private.game_xp(gs.game, gs.season, extract(epoch from gs.finished_at - gs.started_at)) * r.win_bonus)::int,
      private.game_day(gs.finished_at)
    from private.season_rules r where r.season = gs.season
    on conflict (owner, source) do nothing;
  end if;
end;
$$;

-- Report the end of a session from this phone. Returns the game's XP as earned (0: a repeat call,
-- a rushed or unfinished game, or no season); the caps apply when reading (season_progress).
-- p_completed: the game reached its normal end. p_winner: rooms, who won (checked against the
-- other reports). p_solved: solitaires, the deck was solved.
create function public.session_finish(p_session uuid, p_completed boolean, p_winner uuid default null, p_solved boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  gs private.game_sessions;
  g private.games;
  r private.season_rules;
  secs numeric;
  xp numeric := 0;
  today date := private.game_day(now());
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into gs from private.game_sessions where id = p_session;
  if not found or gs.started_at is null or gs.abandoned then raise exception 'no such session' using errcode = 'P0002'; end if;
  perform private.lock_xp(me);
  update private.session_seats set finished_at = now(), completed = coalesce(p_completed, false), winner = p_winner
  where session = p_session and account = me and finished_at is null;
  -- Not a seat, already reported, or left for another game: nothing more.
  if not found then return 0; end if;
  update private.game_sessions set finished_at = coalesce(finished_at, now()) where id = p_session
  returning * into gs;
  select * into g from private.games where id = gs.game;
  secs := extract(epoch from now() - gs.started_at);
  -- Under the minimum length, or not finished: no game was verified.
  if coalesce(p_completed, false) and secs >= g.floor_s then
    insert into private.plays (owner, session, game, room, full_length, solved, game_day)
    values (me, p_session, gs.game, gs.room, secs >= g.full_s, g.win = 'solved' and coalesce(p_solved, false), today)
    on conflict do nothing;
    -- Season XP only while the season it opened in still runs.
    if gs.season is not null and exists (select 1 from public.seasons where id = gs.season and now() < ends_at) then
      select * into r from private.season_rules where season = gs.season;
      xp := private.game_xp(gs.game, gs.season, secs);
      if g.win = 'solved' and p_solved then xp := xp * (1 + r.solved_bonus); end if;
      -- The same game again and again on one game day earns less from the nth time on.
      if (select count(*) from private.plays where owner = me and game = gs.game and game_day = today and session <> p_session) >= r.repeat_from - 1 then
        xp := xp * r.repeat_factor;
      end if;
      insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day)
      values (me, gs.season, 'game:' || p_session::text, 'game', gs.game, round(xp)::int, today)
      on conflict (owner, source) do nothing;
    end if;
  end if;
  -- This report may complete a room's majority, and the achievements of everyone in it.
  perform private.settle_win(p_session, false);
  perform private.evaluate_achievements(st.account) from private.session_seats st
  where st.session = p_session and (gs.room or st.account = me);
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
  perform private.evaluate_achievements(st.account) from private.session_seats st where st.session = p_session;
end;
$$;

-- This account's achievements, evaluated now (a friendship may have come of age since the last
-- game): { unlocked: [id, …], linked, stats: { … } }.
create function public.achievements_mine()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  return private.evaluate_achievements(me);
end;
$$;

/* ---------- Season Pass ---------- */

-- The running season with this user's XP, bank and claims; null when none earns XP.
create or replace function public.season_current()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'levels', s.levels,
    'xp', p.game_xp + p.achievement_xp, 'bank', p.bank,
    'daily_cap', r.daily_cap, 'weekly_limit', r.weekly_limit, 'achievement_weekly', r.achievement_weekly,
    'claims', coalesce((select jsonb_agg(jsonb_build_object('level', c.level, 'track', c.track)) from public.season_claims c where c.owner = auth.uid() and c.season = s.id), '[]'::jsonb),
    'premium', private.has_entitlement(auth.uid(), 'season_pass:' || s.id)
  )
  from public.seasons s
  join private.season_rules r on r.season = s.id
  cross join lateral private.season_progress(auth.uid(), s.id) p
  where s.id = private.current_season();
$$;

-- Claim a level's reward on a track. Idempotent; returns { season, item } (null: no reward there).
--   * The level must be reached with the server's season XP (season_progress), never the phone's.
--   * Premium track: Premium or that season's pass now, and only while the season runs. Levels
--     reached before buying count (retroactive); unreached ones never do.
--   * Free track: stays claimable after the end (it was earned by playing).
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
  if not found or p_track not in ('free', 'premium') or p_level < 0 or p_level >= jsonb_array_length(s.levels)
     or not exists (select 1 from private.season_rules where season = s.id) then
    raise exception 'no such level' using errcode = 'P0002';
  end if;
  if now() < s.starts_at then raise exception 'not started' using errcode = '55000'; end if;
  lv := s.levels -> p_level;
  select p.game_xp + p.achievement_xp into have from private.season_progress(me, s.id) p;
  if have < coalesce((lv ->> 'xp')::int, 2147483647) then raise exception 'not reached' using errcode = '22023'; end if;
  if p_track = 'premium' then
    if not private.has_entitlement(me, 'season_pass:' || s.id) then raise exception 'premium track' using errcode = '42501'; end if;
    if now() >= s.ends_at then raise exception 'season over' using errcode = '55000'; end if;
  end if;
  if jsonb_typeof(lv -> p_track) is distinct from 'object' then return null; end if;
  insert into public.season_claims (owner, season, level, track) values (me, s.id, p_level, p_track)
  on conflict do nothing;
  return jsonb_build_object('season', s.id) || (lv -> p_track);
end;
$$;

-- Every reward this user claimed, with its season: the app owns them as season_item:<season>:<item>.
create or replace function public.season_rewards()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('season', c.season) || (s.levels -> c.level -> c.track)), '[]'::jsonb)
  from public.season_claims c join public.seasons s on s.id = c.season
  where c.owner = auth.uid() and jsonb_typeof(s.levels -> c.level -> c.track) = 'object';
$$;

-- "Delete my data" also forgets sessions, plays, XP, achievements and claims.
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
  for g in select group_id from public.group_members where user_id = me loop
    perform public.group_leave(g);
  end loop;
  delete from private.friend_request_log where user_id = me;
  delete from public.social_profiles where user_id = me;
  delete from private.xp_ledger where owner = me;
  delete from private.achievement_unlocks where owner = me;
  delete from private.plays where owner = me;
  delete from private.wins where winner = me;
  delete from private.session_seats where account = me;
  -- Rooms this user hosted stay (with its id as host only): the others' verified games are theirs.
  delete from private.game_sessions where host = me and not room;
  delete from public.season_claims where owner = me;
end;
$$;

/* ---------- Grants ---------- */

revoke all on table private.games, private.season_rules, private.achievements, private.game_sessions, private.session_seats,
  private.plays, private.wins, private.xp_ledger, private.achievement_unlocks from public, anon, authenticated;
revoke all on function private.game_day(timestamptz), private.lock_xp(uuid), private.current_season(), private.linked(uuid),
  private.qualifies(uuid, timestamptz, text), private.real_participants(uuid, text), private.season_progress(uuid, text),
  private.leave_open_seats(uuid, uuid), private.achievement_award(uuid, text), private.evaluate_achievements(uuid),
  private.game_xp(text, text, numeric), private.settle_win(uuid, boolean) from public, anon, authenticated;
revoke all on function public.session_open(text, boolean), public.session_join(uuid), public.session_begin(uuid),
  public.session_finish(uuid, boolean, uuid, boolean), public.session_settle(uuid), public.achievements_mine() from public, anon;
grant execute on function public.session_open(text, boolean), public.session_join(uuid), public.session_begin(uuid),
  public.session_finish(uuid, boolean, uuid, boolean), public.session_settle(uuid), public.achievements_mine() to authenticated;
-- season_current, season_claim, season_rewards and delete_my_data keep their grants (authenticated only).
