-- Room challenges count only rooms that somebody else played too.
--
-- challenge_progress believed the "room" mark the host's phone sets when it opens a session, so a
-- player alone in a room could finish "room games" and claim daily-room-1 and weekly-room-5. The
-- room metric now asks private.real_participants for a second player, as the room achievements do.
-- Nothing is stored, so it also holds for games from before this migration and after an account
-- merge. Targets, amounts, the other metrics and what was already claimed stay as they are.
--
-- And challenge_claim takes the player's lock, as finishing a game and account_merge do. Without it
-- a claim sent by a guest during its own merge counted the games before the merge and paid the
-- emptied guest after it, next to the account's own claim.
-- Needs 20261210000000_verified_sessions.sql and 20270101000000_owner_decisions.sql.

-- As in 20270101000000_owner_decisions.sql, but for the room metric. It keeps its grants.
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
    -- Another account must have been in the lobby before the start and have a verified game of it too.
    when 'room' then (select count(*) from private.plays p
      where p.owner = p_owner and p.room and (p.at at time zone 'UTC')::date between p_first and p_last
        and exists (select 1 from private.real_participants(p.session, 'room') x where x <> p_owner))
    when 'wins' then (select count(*) from private.wins where winner = p_owner and (at at time zone 'UTC')::date between p_first and p_last)
  end::int
$$;

-- As in 20270101000000_owner_decisions.sql, but for the lock. It keeps its grants.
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
  -- Waits for a merge of this player that is under way (it takes the same lock): what is counted and
  -- paid below is then what the merge left.
  perform private.lock_xp(me);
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
