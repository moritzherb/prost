-- Game coins wait until the player collects them (docs/PHASE5_ECONOMY.md, "Collecting a game's reward").
-- Not applied anywhere. Rollback: supabase/rollbacks/20270107000000_reward_claims_down.sql.
--
-- Until now a finished game paid its coins into the wallet at once, and a confirmed ad added
-- base x (multiplier - 1) later. Now the finish puts the reward aside, once per player and game:
--   * rewards_collect pays it as it is;
--   * or AdMob's confirmation of the game's ad (ad_reward) pays it and the wheel's part in one
--     transaction: base x multiplier in total.
-- Paying takes the row away under the player's lock, so whichever comes first pays and the other
-- finds nothing. The ledger's own key (play:<session>, once per owner) is the second guard. A
-- reward has no end date: closed ads, a lost connection or a restart leave it waiting.
-- Amounts, odds, limits and the standalone ad are unchanged.

/* ---------- Rewards waiting to be collected ---------- */

create table private.game_rewards (
  owner uuid not null,
  -- The finished game (private.plays): with the owner, the reward's identity.
  session uuid not null,
  game text not null,
  -- The game's base coins, as the rules were when it ended, and the day bonus that came with it.
  coins int not null check (coins >= 0),
  day int not null default 0 check (day >= 0),
  game_day date not null,
  at timestamptz not null default now(),
  primary key (owner, session),
  check (coins + day > 0)
);
revoke all on table private.game_rewards from public, anon, authenticated;

-- A verified game sets its reward aside: the base coins and, the first time on a game day, the day
-- bonus (never multiplied). The wallet does not change yet.
create or replace function private.coins_for_play()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r private.coin_rules;
  base int;
  bonus int := 0;
begin
  select * into r from private.coin_rules;
  if not found then return null; end if;
  select case g.length when 'short' then r.short_game when 'medium' then r.medium_game when 'long' then r.long_game when 'session' then r.session_game end
    into base from private.games g where g.id = new.game;
  base := coalesce(base, 0);
  -- The player's lock (as for coins): two games ending together give one day bonus.
  insert into private.coin_wallets (owner) values (new.owner) on conflict do nothing;
  perform 1 from private.coin_wallets where owner = new.owner for update;
  if exists (select 1 from private.coin_ledger where owner = new.owner and source = 'play:' || new.session::text) then return null; end if;
  if coalesce(r.first_game_of_day, 0) > 0
     and not exists (select 1 from private.coin_ledger where owner = new.owner and source = 'day:' || new.game_day::text)
     and not exists (select 1 from private.game_rewards where owner = new.owner and game_day = new.game_day and day > 0) then
    bonus := r.first_game_of_day;
  end if;
  if base + bonus > 0 then
    insert into private.game_rewards (owner, session, game, coins, day, game_day)
      values (new.owner, new.session, new.game, base, bonus, new.game_day)
      on conflict do nothing;
  end if;
  return null;
end;
$$;

-- Pays one waiting reward into the wallet and takes it off the list. Returns what it paid, or null
-- when nothing waits (paid before, or never earned). The caller holds the player's lock.
create function private.reward_pay(p_owner uuid, p_session uuid)
returns int
language plpgsql
set search_path = ''
as $$
declare
  w private.game_rewards;
  paid int := 0;
begin
  delete from private.game_rewards where owner = p_owner and session = p_session returning * into w;
  if w.session is null then return null; end if;
  if private.coin_post(w.owner, 'play:' || w.session::text, 'game', w.coins, w.game_day) is not null then paid := paid + w.coins; end if;
  if private.coin_post(w.owner, 'day:' || w.game_day::text, 'day', w.day, w.game_day) is not null then paid := paid + w.day; end if;
  return paid;
end;
$$;

-- A waiting reward as the phone sees it, with its ad ticket if one was opened.
create function private.game_reward_json(w private.game_rewards)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'session', w.session, 'game', w.game, 'coins', w.coins, 'day', nullif(w.day, 0), 'waiting', true,
    'ads', (select enabled from private.ad_rules),
    'odds', (select jsonb_agg(jsonb_build_object('multiplier', multiplier, 'weight', weight) order by multiplier) from private.wheel_odds),
    'ticket', (select private.ad_ticket_json(t) from private.ad_tickets t where t.owner = w.owner and t.session = w.session order by t.created_at limit 1)
  )
$$;

/* ---------- For the app ---------- */

-- The caller's rewards waiting to be collected, newest first (50 at most: the rest follow once
-- these are collected), and the balance.
create function public.rewards_waiting()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  return jsonb_build_object(
    'balance', coalesce((select balance from private.coin_wallets where owner = me), 0),
    'rewards', coalesce((
      select jsonb_agg(private.game_reward_json(x) order by x.at desc, x.session)
      from (select w from private.game_rewards w where w.owner = me order by w.at desc, w.session limit 50) q, lateral (select (q.w).*) x
    ), '[]'::jsonb)
  );
end;
$$;

-- Collects these rewards as they are, without an ad. 'paid' is what this call added: 0 when they
-- were collected before (a repeated tap, another phone, or the ad paid them).
create function public.rewards_collect(p_sessions uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s uuid;
  paid int := 0;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if coalesce(cardinality(p_sessions), 0) not between 1 and 50 then raise exception 'which rewards' using errcode = '22023'; end if;
  insert into private.coin_wallets (owner) values (me) on conflict do nothing;
  perform 1 from private.coin_wallets where owner = me for update;
  foreach s in array p_sessions loop
    paid := paid + coalesce(private.reward_pay(me, s), 0);
  end loop;
  return jsonb_build_object('paid', paid, 'balance', (select balance from private.coin_wallets where owner = me));
end;
$$;

-- As in 20261228000000_economy_corrections.sql, plus a reward that still waits.
create or replace function public.game_reward(p_session uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  play private.coin_ledger;
  waiting private.game_rewards;
  day int;
  t private.ad_tickets;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into waiting from private.game_rewards where owner = me and session = p_session;
  if waiting.session is not null then return private.game_reward_json(waiting); end if;
  select * into play from private.coin_ledger where owner = me and source = 'play:' || p_session::text and kind = 'game';
  if play.id is null then return null; end if;
  -- The day bonus is posted in the same transaction as the game's coins, so it has the same time.
  select amount into day from private.coin_ledger where owner = me and kind = 'day' and at = play.at;
  select * into t from private.ad_tickets where owner = me and session = p_session order by created_at limit 1;
  return jsonb_build_object(
    'session', p_session,
    'coins', play.amount,
    'day', day,
    'ads', (select enabled from private.ad_rules),
    'odds', (select jsonb_agg(jsonb_build_object('multiplier', multiplier, 'weight', weight) order by multiplier) from private.wheel_odds),
    'ticket', case when t.id is not null then private.ad_ticket_json(t) end
  );
end;
$$;

/* ---------- The game's ad ---------- */

alter table private.ad_tickets drop constraint ad_tickets_refused_check;
alter table private.ad_tickets add constraint ad_tickets_refused_check check (refused in ('expired', 'collected'));

-- As in 20261228000000_economy_corrections.sql, for a reward that still waits: one that was
-- collected can't be multiplied any more (P0002). A ticket not confirmed yet can be used again.
create or replace function public.ad_ticket(p_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r private.ad_rules;
  t private.ad_tickets;
  b int;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.ad_rules;
  if not r.enabled then raise exception 'rewarded ads are off' using errcode = '55000'; end if;
  -- The player's lock (as for coins): two taps at once open one ticket.
  insert into private.coin_wallets (owner) values (me) on conflict do nothing;
  perform 1 from private.coin_wallets where owner = me for update;
  select * into t from private.ad_tickets where owner = me and session = p_session order by created_at limit 1;
  if t.rewarded_at is null then
    select coins into b from private.game_rewards where owner = me and session = p_session;
    if b is null or b <= 0 then raise exception 'no coins for this game' using errcode = 'P0002'; end if;
    if t.id is null then
      insert into private.ad_tickets (owner, session, base, multiplier, expires_at)
        values (me, p_session, b, private.wheel_spin(), now() + make_interval(mins => r.ticket_minutes))
        returning * into t;
    else
      -- Another try after a closed or failed ad: the same roll, with time for this ad.
      update private.ad_tickets set expires_at = now() + make_interval(mins => r.ticket_minutes) where id = t.id returning * into t;
    end if;
  end if;
  return private.ad_ticket_json(t);
end;
$$;

-- As in 20270103000000_standalone_ad_verified.sql, plus: a confirmed wheel ad pays the waiting
-- reward with the wheel's part, or nothing ('collected') when the reward was collected before.
create or replace function public.ad_reward(p_ticket uuid, p_user uuid, p_transaction text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  t private.ad_tickets;
  c private.ad_coin_tickets;
  holder uuid;
  today date := private.utc_today();
begin
  if p_transaction is null or p_transaction !~ '^[A-Za-z0-9._:-]{1,128}$' then raise exception 'bad transaction' using errcode = '22023'; end if;
  select a.owner into holder from private.ad_tickets a where a.id = p_ticket;
  if holder is null then select a.owner into holder from private.ad_coin_tickets a where a.id = p_ticket; end if;
  if holder is null then return 'unknown'; end if;
  if holder is distinct from p_user then return 'mismatch'; end if;
  -- The player's lock, then the ticket again under it.
  insert into private.coin_wallets (owner) values (holder) on conflict do nothing;
  perform 1 from private.coin_wallets w where w.owner = holder for update;
  if exists (select 1 from private.ad_tickets where transaction_id = p_transaction)
    or exists (select 1 from private.ad_coin_tickets where transaction_id = p_transaction) then
    return 'duplicate';
  end if;

  select * into t from private.ad_tickets where id = p_ticket;
  if t.id is not null then
    if t.rewarded_at is not null then return 'duplicate'; end if;
    if t.expires_at < now() then
      update private.ad_tickets set rewarded_at = now(), transaction_id = p_transaction, refused = 'expired' where id = t.id;
      return 'expired';
    end if;
    -- The game's own coins are paid here too, unless the player collected them without the ad: then
    -- this reward is settled and the late confirmation adds nothing.
    if private.reward_pay(t.owner, t.session) is null then
      update private.ad_tickets set rewarded_at = now(), transaction_id = p_transaction, refused = 'collected' where id = t.id;
      return 'collected';
    end if;
    update private.ad_tickets set rewarded_at = now(), transaction_id = p_transaction where id = t.id;
    perform private.coin_post(t.owner, 'wheel:' || t.id::text, 'wheel', t.base * (t.multiplier - 1), private.game_day(now()));
    return 'rewarded';
  end if;

  select * into c from private.ad_coin_tickets where id = p_ticket;
  if c.rewarded_at is not null then return 'duplicate'; end if;
  if c.expires_at < now() then
    update private.ad_coin_tickets set rewarded_at = now(), transaction_id = p_transaction, refused = 'expired' where id = c.id;
    return 'expired';
  end if;
  if not private.verified(c.owner) then
    update private.ad_coin_tickets set rewarded_at = now(), transaction_id = p_transaction, refused = 'unverified' where id = c.id;
    return 'unverified';
  end if;
  if private.coin_ads_paid(c.owner, today) >= (select standalone_daily from private.ad_rules) then
    update private.ad_coin_tickets set rewarded_at = now(), transaction_id = p_transaction, refused = 'limit' where id = c.id;
    return 'limit';
  end if;
  update private.ad_coin_tickets set rewarded_at = now(), transaction_id = p_transaction, utc_day = today where id = c.id;
  perform private.coin_post(c.owner, 'adcoins:' || c.id::text, 'ad', c.coins, private.game_day(now()));
  return 'rewarded';
end;
$$;

/* ---------- Merge and deletion ---------- */

-- As in 20270101000000_owner_decisions.sql, plus the waiting rewards.
create or replace function private.merge_economy(p_guest uuid, p_account uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  n int;
  bal int;
  dup record;
  items int;
  guest_bal int;
  other int;
  pool int;
  take int;
  dups jsonb;
  rid bigint;
begin
  -- Both wallets, in a fixed order.
  insert into private.coin_wallets (owner) values (p_guest), (p_account) on conflict do nothing;
  perform 1 from private.coin_wallets where owner in (p_guest, p_account) order by owner for update;

  -- Rewards nobody collected yet are paid now, to each wallet: a sign-in never costs one, and the
  -- rows below then reconcile like any other coins (the same room game, the same day's bonus).
  perform private.reward_pay(x.owner, x.session) from private.game_rewards x where x.owner in (p_guest, p_account);

  -- The guest's challenge claims the account has too, before anything moves.
  select balance into guest_bal from private.coin_wallets where owner = p_guest;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'source', x.source, 'amount', x.amount) order by x.id), '[]'::jsonb) into dups
    from private.coin_ledger x
    where x.owner = p_guest and x.kind = 'challenge' and x.amount > 0
      and exists (select 1 from private.coin_ledger a where a.owner = p_account and a.source = x.source);
  select coalesce(sum(amount), 0) into other from private.coin_ledger
    where owner = p_guest and amount > 0 and id not in (select (d ->> 'id')::bigint from jsonb_array_elements(dups) d);
  pool := greatest(coalesce(guest_bal, 0) - other, 0);

  update private.coin_ledger x set source = 'merged:' || p_guest::text || ':' || x.source
    where x.owner = p_guest and exists (select 1 from private.coin_ledger a where a.owner = p_account and a.source = x.source);
  update private.coin_ledger set owner = p_account where owner = p_guest;
  get diagnostics n = row_count;
  delete from private.coin_wallets where owner = p_guest returning balance into bal;
  update private.coin_wallets set balance = balance + coalesce(bal, 0), updated_at = now() where owner = p_account;

  for dup in select d ->> 'source' as source, (d ->> 'amount')::int as amount from jsonb_array_elements(dups) d loop
    take := least(dup.amount, pool);
    pool := pool - take;
    insert into private.merge_reviews (guest, account, source, amount, taken, status)
      values (p_guest, p_account, dup.source, dup.amount, take, case when take = dup.amount then 'reversed' else 'review' end)
      on conflict (guest, source) do nothing
      returning id into rid;
    if rid is not null and take > 0 then
      perform private.coin_post(p_account, 'reconcile:' || p_guest::text || ':' || dup.source, 'reconcile', -take);
    end if;
  end loop;

  for dup in
    delete from private.shop_owned x where x.owner = p_guest and exists (select 1 from private.shop_owned a where a.owner = p_account and a.item = x.item)
    returning x.item, x.price
  loop
    perform private.coin_post(p_account, 'refund:' || p_guest::text || ':' || dup.item, 'refund', dup.price);
  end loop;
  update private.shop_owned set owner = p_account where owner = p_guest;
  get diagnostics items = row_count;

  -- Ad tickets stay tied to their game or day; the account holds them from now on.
  update private.ad_tickets set owner = p_account where owner = p_guest;
  update private.ad_coin_tickets set owner = p_account where owner = p_guest;
  -- Bought coins moved with the ledger above; the purchase and refund records follow them.
  update private.coin_purchases set owner = p_account where owner = p_guest;
  update private.coin_refunds set owner = p_account where owner = p_guest;
  return jsonb_build_object('coin_rows', n, 'coins', coalesce(bal, 0), 'items', items, 'duplicates', jsonb_array_length(dups));
end;
$$;

create or replace function private.delete_economy(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update private.coin_purchases set owner = null where owner = p_user;
  update private.coin_refunds set owner = null where owner = p_user;
  update private.merge_reviews set account = null where account = p_user;
  update private.merge_reviews set guest = null where guest = p_user;
  delete from private.ad_tickets where owner = p_user;
  delete from private.ad_coin_tickets where owner = p_user;
  delete from private.shop_owned where owner = p_user;
  delete from private.game_rewards where owner = p_user;
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

/* ---------- Grants ---------- */

revoke all on function private.reward_pay(uuid, uuid), private.game_reward_json(private.game_rewards) from public, anon, authenticated;
revoke all on function public.rewards_waiting(), public.rewards_collect(uuid[]) from public, anon;
grant execute on function public.rewards_waiting(), public.rewards_collect(uuid[]) to authenticated;
