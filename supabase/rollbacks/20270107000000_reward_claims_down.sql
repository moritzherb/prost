-- Undoes 20270107000000_reward_claims.sql: finished games pay at once again. Rewards still waiting
-- are paid into their wallets first, so nobody loses any; earlier ledger rows are not touched.
-- One transaction: any error, and nothing has changed. How to run and check it, and what to do with
-- the migration's history row: docs/STAGING_SETUP.md, "Running the reward claims rollback".

-- Read committed: what is read below is then what was committed before the locks were held.
begin isolation level read committed;
-- For every other lock below (the drops): give up rather than keep players waiting.
set local lock_timeout = '2s';

-- Nobody can add, collect or multiply a reward from here to the commit: finishes wait at plays, all
-- payments at coin_wallets and coin_ledger, and the ad's calls at ad_tickets. The functions take
-- these locks in different orders, so waiting for one while holding another could deadlock with a
-- player. Instead all are taken at once, or let go and tried again; after 10 s it gives up.
do $$
begin
  for i in 1..100 loop
    begin
      lock table private.plays in share row exclusive mode nowait;
      lock table private.coin_wallets in exclusive mode nowait;
      lock table private.coin_ledger in share row exclusive mode nowait;
      lock table private.ad_tickets, private.game_rewards in access exclusive mode nowait;
      return;
    exception when lock_not_available then
      perform pg_sleep(0.1);
    end;
  end loop;
  raise exception 'rewards are in use, nothing was changed: run this again' using errcode = '55P03';
end;
$$;

-- Players wait from here on, and the API ends their calls after 8 s.
set local statement_timeout = '5s';

-- A newer migration may use what is dropped here, or have replaced a function restored here.
do $$
declare
  newer text;
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise notice 'no migration history in this database: make sure that nothing newer was applied';
    return;
  end if;
  select string_agg(version, ', ' order by version) into newer from supabase_migrations.schema_migrations where version > '20270107000000';
  if newer is not null then raise exception 'roll back the newer migrations first: %', newer using errcode = '55000'; end if;
end;
$$;

-- What reward_pay does, for all at once: the same ledger rows, once each, and their sum in the wallet.
-- Dated when the game ended, as the finish would have: game_reward finds a game's day bonus by its time.
with paid as (
  insert into private.coin_ledger (owner, source, kind, amount, game_day, at)
    select w.owner, p.source, p.kind, p.amount, w.game_day, w.at
    from private.game_rewards w,
      lateral (values ('play:' || w.session::text, 'game', w.coins), ('day:' || w.game_day::text, 'day', w.day)) p (source, kind, amount)
    where p.amount > 0
    order by w.at, w.session, p.kind desc
    on conflict (owner, source) do nothing
    returning owner, amount
)
insert into private.coin_wallets as c (owner, balance) select owner, sum(amount) from paid group by owner
  on conflict (owner) do update set balance = c.balance + excluded.balance, updated_at = now();

drop function public.rewards_waiting();
drop function public.rewards_collect(uuid[]);

create or replace function private.coins_for_play()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r private.coin_rules;
  base int;
begin
  select * into r from private.coin_rules;
  if not found then return null; end if;
  select case g.length when 'short' then r.short_game when 'medium' then r.medium_game when 'long' then r.long_game when 'session' then r.session_game end
    into base from private.games g where g.id = new.game;
  perform private.coin_post(new.owner, 'play:' || new.session::text, 'game', coalesce(base, 0), new.game_day);
  perform private.coin_post(new.owner, 'day:' || new.game_day::text, 'day', coalesce(r.first_game_of_day, 0), new.game_day);
  return null;
end;
$$;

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
  day int;
  t private.ad_tickets;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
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
  if t.id is null then
    select amount into b from private.coin_ledger where owner = me and source = 'play:' || p_session::text and kind = 'game';
    if b is null or b <= 0 then raise exception 'no coins for this game' using errcode = 'P0002'; end if;
    insert into private.ad_tickets (owner, session, base, multiplier, expires_at)
      values (me, p_session, b, private.wheel_spin(), now() + make_interval(mins => r.ticket_minutes))
      returning * into t;
  end if;
  return private.ad_ticket_json(t);
end;
$$;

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
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

drop function private.reward_pay(uuid, uuid);
drop function private.game_reward_json(private.game_rewards);
drop table private.game_rewards;

-- A confirmation that came after its reward was collected paid nothing: the closest older word.
update private.ad_tickets set refused = 'expired' where refused = 'collected';
alter table private.ad_tickets drop constraint ad_tickets_refused_check;
alter table private.ad_tickets add constraint ad_tickets_refused_check check (refused in ('expired'));

commit;
