-- Economy corrections after the owner's Phase 5 decisions (docs/PHASE5_ECONOMY.md, "Corrections").
-- Not applied anywhere. Rollback: supabase/rollbacks/20261228000000_economy_corrections_down.sql.
--
--   E2, E3, E4  A rewarded ad belongs to one finished game. Its ticket is opened for that game, the
--               Wheel of Luck is rolled on the server when the ticket is opened (before the ad), and
--               AdMob's verified callback pays the game's base coins x (multiplier - 1) on top of the
--               base coins the game already paid. Nothing carries over to another game. No daily
--               limit and no cooldown; one ticket per game, so the wheel cannot be rolled again.
--               The standalone "coins for an ad" offer and the waiting multiplier are gone.
--   E7          No daily cap on game coins: the cap column and its code are removed.
--   E8          Shop categories: the approved list (no animated looks, no deck themes).
--   E12         Coin package products: dice_coins_500, _1500, _4000, _10000.
--   E14         Refunds of coin packages: recorded once, the coins still provably left from that
--               purchase are taken back, anything already spent is flagged for review. Never below
--               zero, never earned coins or other purchases.
--   E15         Sandbox purchases (TestFlight, Google license testers) never pay coins in this
--               database unless private.purchase_settings.credit_sandbox is set, which only a
--               separate test project may do.

/* ---------- Guards: this migration rewrites ad tickets, so there must be none yet ---------- */

do $$
begin
  if exists (select 1 from private.ad_tickets) or exists (select 1 from private.coin_multipliers)
     or exists (select 1 from private.coin_ledger where kind in ('ad', 'wheel')) then
    raise exception 'rewarded-ad tickets, multipliers or ad coins exist: settle them by hand before this migration' using errcode = '55000';
  end if;
  if exists (select 1 from private.shop_items where category in ('animated', 'deck_theme')) then
    raise exception 'shop items use a category that is no longer approved' using errcode = '55000';
  end if;
end;
$$;

/* ---------- E7: no daily cap on game coins ---------- */

alter table private.coin_rules drop column daily_game_cap;

-- As in 20261224000000_dice_coins.sql without the cap: the game's base coins and, the first time
-- on a game day, the day bonus. Nothing else changes what a game pays.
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

create or replace function public.coins_mine(p_before bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r private.coin_rules;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.coin_rules;
  return jsonb_build_object(
    'balance', coalesce((select balance from private.coin_wallets where owner = me), 0),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'kind', h.kind, 'amount', h.amount, 'at', h.at, 'game', h.game) order by h.id desc)
      from (
        select l.id, l.kind, l.amount, l.at, p.game
        from private.coin_ledger l
        left join private.plays p on l.kind = 'game' and p.owner = me and l.source = 'play:' || p.session::text
        where l.owner = me and (p_before is null or l.id < p_before)
        order by l.id desc
        limit 30
      ) h
    ), '[]'::jsonb),
    'rules', jsonb_build_object('short', r.short_game, 'medium', r.medium_game, 'long', r.long_game, 'session', r.session_game,
      'first_of_day', r.first_game_of_day)
  );
end;
$$;

/* ---------- E2, E3, E4: one rewarded ad per finished game ---------- */

drop function public.ad_offer();
drop function public.ad_ticket(text);
drop function public.ad_status(uuid);
drop function private.ads_on_day(uuid, date);
drop table private.coin_multipliers;
drop table private.ad_tickets;

-- One switch for the post-game ad (off until the owner turns rewarded ads on for a release), and
-- how long a ticket waits for AdMob's confirmation. No amounts, limits or cooldowns.
alter table private.ad_rules drop column ad_coins, drop column daily_limit, drop column cooldown_seconds, drop column multiplier_hours;
alter table private.ad_rules rename column wheel to enabled;

create table private.ad_tickets (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  -- The finished game this ad belongs to, and the base coins it paid (private.coin_ledger play:<session>).
  session uuid not null,
  base int not null check (base > 0),
  -- The wheel, rolled when the ticket was opened. The phone shows it; it never changes.
  multiplier int not null check (multiplier between 1 and 10),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- Set once, by ad_reward: when AdMob confirmed and its transaction id.
  rewarded_at timestamptz,
  transaction_id text unique check (transaction_id ~ '^[A-Za-z0-9._:-]{1,128}$'),
  -- Confirmed after the ticket expired: recorded, not paid.
  refused text check (refused in ('expired'))
);
-- One ticket per game and player (ad_ticket hands the same one out again). Not unique: a merge can
-- bring a guest's ticket for a room game the account also played, and both stay on record.
create index ad_tickets_owner_session on private.ad_tickets (owner, session);

-- What a finished game paid and what its ad can add: the base coins, the day bonus paid with it,
-- whether the post-game ad is on, the wheel's odds and this game's ticket if one was opened.
-- Null when the game paid no coins (not verified, or a game that pays nothing).
create function public.game_reward(p_session uuid)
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

-- A ticket as the phone sees it. 'bonus' is what a confirmed ad adds to the base coins.
create function private.ad_ticket_json(t private.ad_tickets)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ticket', t.id, 'session', t.session, 'base', t.base, 'multiplier', t.multiplier, 'bonus', t.base * (t.multiplier - 1),
    'expires_at', t.expires_at, 'confirmed', t.rewarded_at is not null, 'refused', t.refused,
    'balance', coalesce((select balance from private.coin_wallets where owner = t.owner), 0)
  )
$$;

-- Open the ad for one finished game: the wheel is rolled here, once, before any ad. Asking again
-- returns the same ticket (paid, open or expired), so there is no second roll. Refused while the
-- post-game ad is off (55000) and for a game that paid this player no coins (P0002).
create function public.ad_ticket(p_session uuid)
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

-- A ticket's outcome, for the player who holds it (polled after the ad closes).
create function public.ad_status(p_ticket uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  t private.ad_tickets;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into t from private.ad_tickets where id = p_ticket and owner = me;
  if t.id is null then raise exception 'no such ticket' using errcode = 'P0002'; end if;
  return private.ad_ticket_json(t);
end;
$$;

-- AdMob confirmed an ad (the Edge Function checked Google's signature). Pays the ticket once, as
-- wheel:<ticket> of base x (multiplier - 1): 'rewarded'. Anything else pays nothing: 'unknown'
-- ticket, 'mismatch' (another user), 'duplicate' (this ticket or transaction was confirmed before),
-- 'expired'. Same signature as 20261226000000, so admob-ssv is unchanged.
create or replace function public.ad_reward(p_ticket uuid, p_user uuid, p_transaction text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  t private.ad_tickets;
begin
  if p_transaction is null or p_transaction !~ '^[A-Za-z0-9._:-]{1,128}$' then raise exception 'bad transaction' using errcode = '22023'; end if;
  select * into t from private.ad_tickets where id = p_ticket;
  if t.id is null then return 'unknown'; end if;
  if t.owner is distinct from p_user then return 'mismatch'; end if;
  -- The player's lock, then the ticket again under it.
  insert into private.coin_wallets (owner) values (t.owner) on conflict do nothing;
  perform 1 from private.coin_wallets where owner = t.owner for update;
  select * into t from private.ad_tickets where id = p_ticket;
  if t.rewarded_at is not null or exists (select 1 from private.ad_tickets where transaction_id = p_transaction) then
    return 'duplicate';
  end if;
  if t.expires_at < now() then
    update private.ad_tickets set rewarded_at = now(), transaction_id = p_transaction, refused = 'expired' where id = t.id;
    return 'expired';
  end if;
  update private.ad_tickets set rewarded_at = now(), transaction_id = p_transaction where id = t.id;
  -- x1 adds nothing (coin_post skips zero); the ticket is still settled.
  perform private.coin_post(t.owner, 'wheel:' || t.id::text, 'wheel', t.base * (t.multiplier - 1), private.game_day(now()));
  return 'rewarded';
end;
$$;

/* ---------- E8: approved shop categories ---------- */

delete from private.shop_prices where category in ('animated', 'deck_theme');

/* ---------- E12, E14, E15: coin packages, sandbox purchases, refunds ---------- */

update private.coin_packages set product = replace(product, 'prost_coins_', 'dice_coins_') where product like 'prost\_coins\_%';

-- E15: whether sandbox purchases pay coins in this database. Production keeps false; only a
-- separate test project (its own database, its own wallets) may set it.
create table private.purchase_settings (
  id boolean primary key default true check (id),
  credit_sandbox boolean not null default false
);
insert into private.purchase_settings default values;

-- A purchase recorded but not paid (a sandbox purchase in production) has no credited_at.
alter table private.coin_purchases alter column credited_at drop not null, alter column credited_at drop default;
alter table private.coin_purchases add column refunded_at timestamptz;

-- E14: one row per refunded or charged-back purchase.
create table private.coin_refunds (
  transaction text primary key references private.coin_purchases (transaction),
  owner uuid,
  -- What the purchase paid, and what the refund took back from the wallet.
  coins int not null check (coins >= 0),
  taken int not null check (taken >= 0 and taken <= coins),
  -- taken: all coins back. review: some or all were spent (coins - taken still open).
  -- not_credited: the purchase never paid (sandbox). no_owner: the owner deleted their data.
  status text not null check (status in ('taken', 'review', 'not_credited', 'no_owner')),
  reason text check (reason ~ '^[A-Z_]{1,40}$'),
  recorded_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index coin_refunds_review on private.coin_refunds (recorded_at) where status = 'review' and reviewed_at is null;

alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap', 'revoke'));

-- As in 20261227000000_coin_purchases.sql, plus: a row whose sandbox flag is not a boolean is
-- skipped (its environment is unknown; a later sync with the flag can still pay it), and a sandbox
-- purchase is recorded without paying unless credit_sandbox is set.
create or replace function public.coin_purchases_record(p_user uuid, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  pack private.coin_packages;
  txn text;
  sandbox boolean;
  pays boolean;
  paid int := 0;
  credit_sandbox boolean := (select s.credit_sandbox from private.purchase_settings s);
begin
  if p_user is null or coalesce(jsonb_typeof(p_rows), '') <> 'array' then raise exception 'bad purchases' using errcode = '22023'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'too many purchases' using errcode = '54000'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(r) <> 'object' then continue; end if;
    txn := r ->> 'transaction';
    if txn is null or txn !~ '^[A-Za-z0-9._:-]{1,128}$' then continue; end if;
    if coalesce(jsonb_typeof(r -> 'sandbox'), '') <> 'boolean' then continue; end if;
    sandbox := (r ->> 'sandbox')::boolean;
    select * into pack from private.coin_packages where product = r ->> 'product';
    -- An inactive package still pays: it was sold while it was on sale.
    if pack.product is null then continue; end if;
    pays := not sandbox or coalesce(credit_sandbox, false);
    insert into private.coin_purchases (transaction, owner, product, coins, store, sandbox, purchased_at, credited_at)
      values (
        txn, p_user, pack.product, pack.coins,
        case when (r ->> 'store') ~ '^[a-z_]{1,32}$' then r ->> 'store' end,
        sandbox,
        case when jsonb_typeof(r -> 'purchased_at') = 'string' and (r ->> 'purchased_at') ~ '^\d{4}-\d{2}-\d{2}T' then (r ->> 'purchased_at')::timestamptz end,
        case when pays then now() end
      )
      on conflict (transaction) do nothing;
    if found and pays then
      perform private.coin_post(p_user, 'iap:' || txn, 'iap', pack.coins);
      paid := paid + pack.coins;
    end if;
  end loop;
  return paid;
end;
$$;

-- RevenueCat reported a refund or chargeback of one store transaction (the Edge Function checked
-- that RevenueCat no longer lists it). Recorded once; a repeat answers 'duplicate', an unknown
-- transaction 'unknown'. Otherwise the coins provably left from this purchase go back:
--   balance - every coin credited that was not bought - every other unrefunded purchase,
-- at most the purchase's coins and never below zero. That assumes spending took bought coins
-- first, so earned coins and other purchases are never taken. What could not be taken is left for
-- review ('review'); the server does not guess which coins were spent.
create function public.coin_refund_record(p_transaction text, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p private.coin_purchases;
  bal int;
  earned int;
  others int;
  take int;
  why text := case when p_reason ~ '^[A-Z_]{1,40}$' then p_reason end;
  st text;
begin
  if p_transaction is null or p_transaction !~ '^[A-Za-z0-9._:-]{1,128}$' then raise exception 'bad transaction' using errcode = '22023'; end if;
  select * into p from private.coin_purchases where transaction = p_transaction for update;
  if p.transaction is null then return 'unknown'; end if;
  if exists (select 1 from private.coin_refunds where transaction = p_transaction) then return 'duplicate'; end if;
  update private.coin_purchases set refunded_at = now() where transaction = p_transaction;
  if p.credited_at is null then
    insert into private.coin_refunds (transaction, owner, coins, taken, status, reason) values (p_transaction, p.owner, 0, 0, 'not_credited', why);
    return 'not_credited';
  end if;
  if p.owner is null then
    insert into private.coin_refunds (transaction, owner, coins, taken, status, reason) values (p_transaction, null, p.coins, 0, 'no_owner', why);
    return 'no_owner';
  end if;
  insert into private.coin_wallets (owner) values (p.owner) on conflict do nothing;
  select balance into bal from private.coin_wallets where owner = p.owner for update;
  select coalesce(sum(amount), 0) into earned from private.coin_ledger where owner = p.owner and amount > 0 and kind <> 'iap';
  select coalesce(sum(coins), 0) into others from private.coin_purchases
    where owner = p.owner and transaction <> p_transaction and credited_at is not null and refunded_at is null;
  take := least(p.coins, greatest(bal - earned - others, 0));
  if take > 0 then perform private.coin_post(p.owner, 'revoke:' || p_transaction, 'revoke', -take); end if;
  st := case when take = p.coins then 'taken' else 'review' end;
  insert into private.coin_refunds (transaction, owner, coins, taken, status, reason) values (p_transaction, p.owner, p.coins, take, st, why);
  return st;
end;
$$;

/* ---------- Merge and deletion ---------- */

-- As in 20261227000000_coin_purchases.sql, without multipliers; refund records follow their owner.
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
begin
  -- Both wallets, in a fixed order.
  insert into private.coin_wallets (owner) values (p_guest), (p_account) on conflict do nothing;
  perform 1 from private.coin_wallets where owner in (p_guest, p_account) order by owner for update;
  update private.coin_ledger x set source = 'merged:' || p_guest::text || ':' || x.source
    where x.owner = p_guest and exists (select 1 from private.coin_ledger a where a.owner = p_account and a.source = x.source);
  update private.coin_ledger set owner = p_account where owner = p_guest;
  get diagnostics n = row_count;
  delete from private.coin_wallets where owner = p_guest returning balance into bal;
  update private.coin_wallets set balance = balance + coalesce(bal, 0), updated_at = now() where owner = p_account;

  for dup in
    delete from private.shop_owned x where x.owner = p_guest and exists (select 1 from private.shop_owned a where a.owner = p_account and a.item = x.item)
    returning x.item, x.price
  loop
    perform private.coin_post(p_account, 'refund:' || p_guest::text || ':' || dup.item, 'refund', dup.price);
  end loop;
  update private.shop_owned set owner = p_account where owner = p_guest;
  get diagnostics items = row_count;

  -- Ad tickets stay tied to their game; the account holds them from now on.
  update private.ad_tickets set owner = p_account where owner = p_guest;
  -- Bought coins moved with the ledger above; the purchase and refund records follow them.
  update private.coin_purchases set owner = p_account where owner = p_guest;
  update private.coin_refunds set owner = p_account where owner = p_guest;
  return jsonb_build_object('coin_rows', n, 'coins', coalesce(bal, 0), 'items', items);
end;
$$;

-- As in 20261227000000_coin_purchases.sql, without multipliers. Purchase and refund records stay
-- without their owner, so a deleted account can't be paid or refunded twice.
create or replace function private.delete_economy(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update private.coin_purchases set owner = null where owner = p_user;
  update private.coin_refunds set owner = null where owner = p_user;
  delete from private.ad_tickets where owner = p_user;
  delete from private.shop_owned where owner = p_user;
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

/* ---------- Grants ---------- */

revoke all on table private.ad_tickets, private.purchase_settings, private.coin_refunds from public, anon, authenticated;
revoke all on function private.ad_ticket_json(private.ad_tickets) from public, anon, authenticated;
revoke all on function public.game_reward(uuid), public.ad_ticket(uuid), public.ad_status(uuid) from public, anon;
grant execute on function public.game_reward(uuid), public.ad_ticket(uuid), public.ad_status(uuid) to authenticated;
revoke all on function public.coin_refund_record(text, text) from public, anon, authenticated;
grant execute on function public.coin_refund_record(text, text) to service_role;
-- coins_for_play, coins_mine, ad_reward, coin_purchases_record and the economy hooks keep their grants (create or replace).
