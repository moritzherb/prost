-- Rollback of supabase/migrations/20270109000000_room_challenge_participants.sql: a player alone in a
-- room can finish room challenges again, so keep challenges off (challenge_rules.enabled) after it.
-- No data changes in either direction. One transaction: any error, and nothing has changed.

begin;

-- Both as in 20270101000000_owner_decisions.sql.
create or replace function private.challenge_progress(p_owner uuid, p_metric text, p_first date, p_last date)
returns int
language sql
stable
set search_path = ''
as $$
  select case p_metric
    when 'games' then (select count(*) from private.plays where owner = p_owner and (at at time zone 'UTC')::date between p_first and p_last)
    when 'tried' then (select count(distinct game) from private.plays where owner = p_owner and (at at time zone 'UTC')::date between p_first and p_last)
    when 'long' then (select count(*) from private.plays p join private.games g on g.id = p.game
      where p.owner = p_owner and (p.at at time zone 'UTC')::date between p_first and p_last and g.length = 'long' and p.full_length)
    when 'room' then (select count(*) from private.plays where owner = p_owner and room and (at at time zone 'UTC')::date between p_first and p_last)
    when 'wins' then (select count(*) from private.wins where winner = p_owner and (at at time zone 'UTC')::date between p_first and p_last)
  end::int
$$;

create or replace function public.challenge_claim(p_challenge text)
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
  if not found or not (select enabled from private.challenge_rules) then raise exception 'no such challenge' using errcode = 'P0002'; end if;
  select * into p from private.challenge_period(c.period, private.utc_today());
  if private.challenge_pick(c.period, p.first_day) is distinct from c.id then raise exception 'not this period''s challenge' using errcode = 'P0002'; end if;
  if private.challenge_progress(me, c.metric, p.first_day, p.last_day) < c.target then
    raise exception 'not done yet' using errcode = '22023';
  end if;
  select case c.period when 'daily' then r.daily_coins else r.weekly_coins end into coins from private.challenge_rules r;
  bal := private.coin_post(me, 'challenge:' || c.id || ':' || p.key, 'challenge', coins, private.game_day(now()));
  return jsonb_build_object('challenge', c.id, 'claimed', bal is not null, 'coins', coins,
    'balance', (select balance from private.coin_wallets where owner = me));
end;
$$;

commit;
