-- Daily and weekly challenges (docs/PHASE5_ECONOMY.md, "Corrections": E6).
--   * A challenge counts verified activity (private.plays, private.wins) inside its period and
--     pays Dice Coins once per account and period: 15 for a daily one, 50 for a weekly one
--     (private.challenge_rules, change them with an update). The ledger source
--     challenge:<id>:<period> makes a second claim, a retry or a second phone pay nothing.
--   * private.challenges is empty: which challenges exist is not decided yet. Rows can be added
--     without a migration. Metrics: games (verified games), tried (different games), long (long
--     games at full length), room (room games), wins (room wins).
--   * A daily period is one game day (10:00 to 10:00 UTC). A weekly period is Monday to Sunday in
--     game days. The weekly anchor is provisional until the owner confirms it.
-- Not applied anywhere. Rollback: supabase/rollbacks/20261231000000_challenges_down.sql (refuses
-- once a challenge has paid coins).

create table private.challenge_rules (
  only_row boolean primary key default true check (only_row),
  daily_coins int not null default 15 check (daily_coins between 0 and 100000),
  weekly_coins int not null default 50 check (weekly_coins between 0 and 100000)
);
insert into private.challenge_rules default values;

create table private.challenges (
  id text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  period text not null check (period in ('daily', 'weekly')),
  metric text not null check (metric in ('games', 'tried', 'long', 'room', 'wins')),
  target int not null check (target between 1 and 1000),
  active boolean not null default true
);

alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check
  check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap', 'revoke', 'achievement', 'challenge'));

-- The period that contains a game day: its key (part of the ledger source) and its game days.
create function private.challenge_period(p_period text, p_day date)
returns table (key text, first_day date, last_day date)
language sql
immutable
set search_path = ''
as $$
  select case when p_period = 'daily' then to_char(p_day, 'YYYY-MM-DD') else 'w' || to_char(date_trunc('week', p_day)::date, 'YYYY-MM-DD') end,
    case when p_period = 'daily' then p_day else date_trunc('week', p_day)::date end,
    case when p_period = 'daily' then p_day else date_trunc('week', p_day)::date + 6 end
$$;

-- How far an account is on a metric between two game days, from verified records only.
create function private.challenge_progress(p_owner uuid, p_metric text, p_first date, p_last date)
returns int
language sql
stable
set search_path = ''
as $$
  select case p_metric
    when 'games' then (select count(*) from private.plays where owner = p_owner and game_day between p_first and p_last)
    when 'tried' then (select count(distinct game) from private.plays where owner = p_owner and game_day between p_first and p_last)
    when 'long' then (select count(*) from private.plays p join private.games g on g.id = p.game
      where p.owner = p_owner and p.game_day between p_first and p_last and g.length = 'long' and p.full_length)
    when 'room' then (select count(*) from private.plays where owner = p_owner and room and game_day between p_first and p_last)
    when 'wins' then (select count(*) from private.wins where winner = p_owner and game_day between p_first and p_last)
  end::int
$$;

-- This account's active challenges for the current periods, with progress and claims.
create function public.challenges_mine()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  today date := private.game_day(now());
  r private.challenge_rules;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.challenge_rules;
  return jsonb_build_object('challenges', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'period', c.period, 'metric', c.metric, 'target', c.target,
      'progress', least(private.challenge_progress(me, c.metric, p.first_day, p.last_day), c.target),
      'coins', case c.period when 'daily' then r.daily_coins else r.weekly_coins end,
      'claimed', exists (select 1 from private.coin_ledger l where l.owner = me and l.source = 'challenge:' || c.id || ':' || p.key),
      'ends_at', ((p.last_day + 1)::timestamp + interval '10 hours') at time zone 'UTC'
    ) order by c.period, c.id)
    from private.challenges c cross join lateral private.challenge_period(c.period, today) p
    where c.active
  ), '[]'::jsonb));
end;
$$;

-- Claims a challenge done in the current period. Idempotent: a repeat returns claimed false.
--   P0002: no such active challenge. 22023: not done yet.
create function public.challenge_claim(p_challenge text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c private.challenges;
  p record;
  coins int;
  bal int;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into c from private.challenges where id = p_challenge and active;
  if not found then raise exception 'no such challenge' using errcode = 'P0002'; end if;
  select * into p from private.challenge_period(c.period, private.game_day(now()));
  if private.challenge_progress(me, c.metric, p.first_day, p.last_day) < c.target then
    raise exception 'not done yet' using errcode = '22023';
  end if;
  select case c.period when 'daily' then r.daily_coins else r.weekly_coins end into coins from private.challenge_rules r;
  bal := private.coin_post(me, 'challenge:' || c.id || ':' || p.key, 'challenge', coins, private.game_day(now()));
  return jsonb_build_object('challenge', c.id, 'claimed', bal is not null, 'coins', coins,
    'balance', (select balance from private.coin_wallets where owner = me));
end;
$$;

revoke all on table private.challenge_rules, private.challenges from public, anon, authenticated;
revoke all on function private.challenge_period(text, date), private.challenge_progress(uuid, text, date, date),
  public.challenges_mine(), public.challenge_claim(text) from public, anon, authenticated;
grant execute on function public.challenges_mine(), public.challenge_claim(text) to authenticated;
