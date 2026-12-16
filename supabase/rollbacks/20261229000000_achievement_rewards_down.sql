-- Undo 20261229000000_achievement_rewards.sql. Refuses once one of the new achievements is
-- unlocked or an achievement has paid Dice Coins: those are earned records and stay (the
-- migration is forward-only from then on).
do $$
begin
  if exists (select 1 from private.achievement_unlocks where achievement in ('games-500', 'games-1000', 'verified-account'))
     or exists (select 1 from private.coin_ledger where kind = 'achievement') then
    raise exception 'achievement rewards are in use; this rollback would remove earned records' using errcode = '55000';
  end if;
end;
$$;

create or replace function public.achievements_mine()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  result := private.evaluate_achievements(me);
  return jsonb_set(result, '{stats}', (result -> 'stats') || jsonb_build_object(
    'full_needed', (select count(*) from private.games g where g.added_at <= now() - interval '30 days'),
    'full_tried', (select count(*) from private.games g where g.added_at <= now() - interval '30 days'
      and exists (select 1 from private.plays p where p.owner = me and p.game = g.id and p.full_length))
  ));
end;
$$;

create or replace function private.evaluate_achievements(p_owner uuid)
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

create or replace function private.achievement_award(p_owner uuid, p_achievement text)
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

drop function private.achievement_coins(uuid);
drop function private.verified(uuid);

alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap', 'revoke'));

delete from private.achievements where id in ('games-500', 'games-1000', 'verified-account');
alter table private.achievements drop column provisional;
alter table private.achievements drop column coins;
alter table private.achievements alter column xp set not null;
