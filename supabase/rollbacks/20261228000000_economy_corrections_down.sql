-- Rollback of 20261228000000_economy_corrections.sql: back to the state after
-- 20261227000000_coin_purchases.sql (standalone ad offer, waiting multiplier, optional daily cap,
-- prost_coins_* products, sandbox purchases paid, refunds ignored).
--
-- It never deletes financial records. It stops before changing anything when this migration's
-- records exist: post-game ad tickets, wheel coins, refunds, taken-back coins or sandbox purchases
-- recorded without paying. Once those exist the correction can only be undone by a new forward
-- migration that decides what to do with them.

do $$
begin
  if exists (select 1 from private.ad_tickets) or exists (select 1 from private.coin_refunds)
     or exists (select 1 from private.coin_ledger where kind in ('wheel', 'revoke'))
     or exists (select 1 from private.coin_purchases where credited_at is null or refunded_at is not null) then
    raise exception 'economy records from 20261228000000 exist: write a forward migration instead of rolling back' using errcode = '55000';
  end if;
end;
$$;

/* ---------- Purchases ---------- */

drop function public.coin_refund_record(text, text);
drop table private.coin_refunds;
drop table private.purchase_settings;
alter table private.coin_purchases drop column refunded_at;
alter table private.coin_purchases alter column credited_at set default now(), alter column credited_at set not null;
update private.coin_packages set product = replace(product, 'dice_coins_', 'prost_coins_') where product like 'dice\_coins\_%';
alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap'));

-- As in 20261227000000_coin_purchases.sql.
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
  paid int := 0;
begin
  if p_user is null or coalesce(jsonb_typeof(p_rows), '') <> 'array' then raise exception 'bad purchases' using errcode = '22023'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'too many purchases' using errcode = '54000'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(r) <> 'object' then continue; end if;
    txn := r ->> 'transaction';
    if txn is null or txn !~ '^[A-Za-z0-9._:-]{1,128}$' then continue; end if;
    select * into pack from private.coin_packages where product = r ->> 'product';
    -- An inactive package still pays: it was sold while it was on sale.
    if pack.product is null then continue; end if;
    insert into private.coin_purchases (transaction, owner, product, coins, store, sandbox, purchased_at)
      values (
        txn, p_user, pack.product, pack.coins,
        case when (r ->> 'store') ~ '^[a-z_]{1,32}$' then r ->> 'store' end,
        coalesce(jsonb_typeof(r -> 'sandbox') = 'boolean' and (r ->> 'sandbox')::boolean, false),
        case when jsonb_typeof(r -> 'purchased_at') = 'string' and (r ->> 'purchased_at') ~ '^\d{4}-\d{2}-\d{2}T' then (r ->> 'purchased_at')::timestamptz end
      )
      on conflict (transaction) do nothing;
    if found then
      perform private.coin_post(p_user, 'iap:' || txn, 'iap', pack.coins);
      paid := paid + pack.coins;
    end if;
  end loop;
  return paid;
end;
$$;

/* ---------- Shop categories ---------- */

insert into private.shop_prices (category, price) values ('animated', 1200), ('deck_theme', 1500) on conflict do nothing;

/* ---------- Rewarded ads as in 20261226000000_rewarded_ads.sql ---------- */

drop function public.game_reward(uuid);
drop function public.ad_ticket(uuid);
drop function public.ad_status(uuid);
drop function private.ad_ticket_json(private.ad_tickets);
drop table private.ad_tickets;
alter table private.ad_rules rename column enabled to wheel;
alter table private.ad_rules
  add column ad_coins int check (ad_coins > 0),
  add column daily_limit int check (daily_limit > 0),
  add column cooldown_seconds int check (cooldown_seconds >= 0),
  add column multiplier_hours int check (multiplier_hours > 0);

create table private.ad_tickets (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  purpose text not null check (purpose in ('coins', 'wheel')),
  -- What the offer said before the ad (coins tickets); paid as said even if the rule changes.
  coins int check (coins > 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- Set once, by ad_reward: when AdMob confirmed, its transaction id and the game day it counts on.
  rewarded_at timestamptz,
  transaction_id text unique check (transaction_id ~ '^[A-Za-z0-9._:-]{1,128}$'),
  game_day date,
  -- What the wheel gave (wheel tickets).
  multiplier int,
  -- Confirmed but not paid: over the day's limit, expired, or a multiplier was already waiting.
  refused text check (refused in ('limit', 'expired', 'waiting')),
  check ((purpose = 'coins') = (coins is not null))
);
create index ad_tickets_owner_day on private.ad_tickets (owner, game_day);
create index ad_tickets_owner_open on private.ad_tickets (owner, purpose) where rewarded_at is null;

create table private.coin_multipliers (
  owner uuid primary key,
  multiplier int not null check (multiplier > 1),
  ticket uuid not null unique,
  won_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create function private.ads_on_day(p_owner uuid, p_day date)
returns int
language sql
stable
set search_path = ''
as $$ select count(*)::int from private.ad_tickets where owner = p_owner and game_day = p_day and coalesce(refused, '') <> 'expired' $$;


create function public.ad_offer()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r private.ad_rules;
  on_coins boolean;
  on_wheel boolean;
  used int;
  last timestamptz;
  m private.coin_multipliers;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.ad_rules;
  on_coins := r.ad_coins is not null and r.daily_limit is not null and r.cooldown_seconds is not null;
  on_wheel := r.wheel and r.daily_limit is not null and r.cooldown_seconds is not null and r.multiplier_hours is not null;
  used := private.ads_on_day(me, private.game_day(now()));
  select max(rewarded_at) into last from private.ad_tickets where owner = me and refused is null;
  select * into m from private.coin_multipliers where owner = me and expires_at > now();
  return jsonb_build_object(
    'coins', case when on_coins then r.ad_coins end,
    'wheel', on_wheel,
    'left', case when on_coins or on_wheel then greatest(r.daily_limit - used, 0) end,
    'next_at', case when (on_coins or on_wheel) and last is not null then last + make_interval(secs => r.cooldown_seconds) end,
    'multiplier', case when m.owner is not null then jsonb_build_object('value', m.multiplier, 'expires_at', m.expires_at) end,
    'odds', case when on_wheel then (select jsonb_agg(jsonb_build_object('multiplier', multiplier, 'weight', weight) order by multiplier) from private.wheel_odds) end
  );
end;
$$;

-- A ticket for one rewarded ad, before it is shown. Refused while the kind is off (55000), over
-- the day's limit or inside the cooldown (54000), or for the wheel while a multiplier waits
-- (55000: multipliers don't stack). An open ticket of the same kind is handed out again.
create function public.ad_ticket(p_purpose text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r private.ad_rules;
  t private.ad_tickets;
  last timestamptz;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if p_purpose is null or p_purpose not in ('coins', 'wheel') then raise exception 'no such ad' using errcode = '22023'; end if;
  select * into r from private.ad_rules;
  if r.daily_limit is null or r.cooldown_seconds is null
     or (p_purpose = 'coins' and r.ad_coins is null)
     or (p_purpose = 'wheel' and (not r.wheel or r.multiplier_hours is null)) then
    raise exception 'rewarded ads are off' using errcode = '55000';
  end if;
  -- One at a time per player: the wallet row is the player's lock (as for coins).
  insert into private.coin_wallets (owner) values (me) on conflict do nothing;
  perform 1 from private.coin_wallets where owner = me for update;
  if p_purpose = 'wheel' and exists (select 1 from private.coin_multipliers where owner = me and expires_at > now()) then
    raise exception 'a multiplier is waiting' using errcode = '55000';
  end if;
  if private.ads_on_day(me, private.game_day(now())) >= r.daily_limit then
    raise exception 'no more ads today' using errcode = '54000';
  end if;
  select max(rewarded_at) into last from private.ad_tickets where owner = me and refused is null;
  if last is not null and last + make_interval(secs => r.cooldown_seconds) > now() then
    raise exception 'wait a little' using errcode = '54000';
  end if;
  select * into t from private.ad_tickets
    where owner = me and purpose = p_purpose and rewarded_at is null and expires_at > now()
    order by created_at desc limit 1;
  if t.id is null then
    insert into private.ad_tickets (owner, purpose, coins, expires_at)
      values (me, p_purpose, case when p_purpose = 'coins' then r.ad_coins end, now() + make_interval(mins => r.ticket_minutes))
      returning * into t;
  end if;
  return jsonb_build_object('ticket', t.id, 'purpose', t.purpose, 'coins', t.coins, 'expires_at', t.expires_at);
end;
$$;

-- A ticket's outcome, for the phone that holds it (polled after the ad closes): not confirmed yet,
-- paid (coins, or the wheel's multiplier) or refused, with the balance.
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
  return jsonb_build_object(
    'ticket', t.id, 'purpose', t.purpose, 'confirmed', t.rewarded_at is not null, 'refused', t.refused,
    'coins', t.coins, 'multiplier', t.multiplier,
    'balance', coalesce((select balance from private.coin_wallets where owner = me), 0)
  );
end;
$$;

/* ---------- For the AdMob callback (service_role only) ---------- */

-- AdMob confirmed an ad (the Edge Function checked Google's signature). Pays the ticket once:
-- 'rewarded'. Anything else pays nothing: 'unknown' ticket, 'mismatch' (another user), 'duplicate'
-- (this ticket or this transaction was confirmed before), 'expired', 'limit', 'waiting'.
create or replace function public.ad_reward(p_ticket uuid, p_user uuid, p_transaction text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r private.ad_rules;
  t private.ad_tickets;
  day date := private.game_day(now());
  why text;
  m int;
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
  select * into r from private.ad_rules;
  if t.expires_at < now() then
    why := 'expired';
  elsif r.daily_limit is null or private.ads_on_day(t.owner, day) >= r.daily_limit then
    why := 'limit';
  elsif t.purpose = 'wheel' and exists (select 1 from private.coin_multipliers where owner = t.owner and expires_at > now()) then
    why := 'waiting';
  end if;
  if why is null and t.purpose = 'wheel' then m := private.wheel_spin(); end if;
  update private.ad_tickets set rewarded_at = now(), transaction_id = p_transaction, game_day = day, refused = why, multiplier = m
    where id = t.id;
  if why is not null then return why; end if;
  if t.purpose = 'coins' then
    perform private.coin_post(t.owner, 'ad:' || t.id::text, 'ad', t.coins, day);
  elsif m > 1 then
    -- 24 hours only if E4 was unset after this ticket was given; ad_ticket refuses the wheel while it is unset.
    delete from private.coin_multipliers where owner = t.owner;
    insert into private.coin_multipliers (owner, multiplier, ticket, expires_at)
      values (t.owner, m, t.id, now() + make_interval(hours => coalesce(r.multiplier_hours, 24)));
  end if;
  return 'rewarded';
end;
$$;

/* ---------- Game coins: the optional daily cap and the multiplier ---------- */

alter table private.coin_rules add column daily_game_cap int check (daily_game_cap >= 0);

-- As in 20261224000000_dice_coins.sql.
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
      'first_of_day', r.first_game_of_day, 'daily_cap', r.daily_game_cap)
  );
end;
$$;

-- As in 20261226000000_rewarded_ads.sql.
create or replace function private.coins_for_play()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r private.coin_rules;
  base int;
  earned int;
  m private.coin_multipliers;
begin
  select * into r from private.coin_rules;
  if not found then return null; end if;
  select case g.length when 'short' then r.short_game when 'medium' then r.medium_game when 'long' then r.long_game when 'session' then r.session_game end
    into base from private.games g where g.id = new.game;
  if r.daily_game_cap is not null and coalesce(base, 0) > 0 then
    -- Under the same wallet lock coin_post takes, so two games ending together can't both slip under.
    insert into private.coin_wallets (owner) values (new.owner) on conflict do nothing;
    perform 1 from private.coin_wallets where owner = new.owner for update;
    select coalesce(sum(amount), 0) into earned from private.coin_ledger where owner = new.owner and game_day = new.game_day and kind = 'game';
    base := least(base, greatest(r.daily_game_cap - earned, 0));
  end if;
  if private.coin_post(new.owner, 'play:' || new.session::text, 'game', coalesce(base, 0), new.game_day) is not null and coalesce(base, 0) > 0 then
    -- Deleting the row is what uses it: a second game ending at the same time finds nothing.
    delete from private.coin_multipliers where owner = new.owner returning * into m;
    if m.owner is not null and m.expires_at > now() then
      perform private.coin_post(new.owner, 'wheel:' || m.ticket::text, 'wheel', base * (m.multiplier - 1), new.game_day);
    end if;
  end if;
  perform private.coin_post(new.owner, 'day:' || new.game_day::text, 'day', coalesce(r.first_game_of_day, 0), new.game_day);
  return null;
end;
$$;

/* ---------- Merge and deletion as in 20261227000000_coin_purchases.sql ---------- */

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

  -- Ad tickets count on the account's day from now on. A waiting multiplier moves only if the
  -- account has none (they don't stack).
  update private.ad_tickets set owner = p_account where owner = p_guest;
  delete from private.coin_multipliers x where x.owner = p_guest and exists (select 1 from private.coin_multipliers a where a.owner = p_account);
  update private.coin_multipliers set owner = p_account where owner = p_guest;
  -- Bought coins moved with the ledger above; the purchase records follow them.
  update private.coin_purchases set owner = p_account where owner = p_guest;
  return jsonb_build_object('coin_rows', n, 'coins', coalesce(bal, 0), 'items', items);
end;
$$;

create or replace function private.delete_economy(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from private.coin_multipliers where owner = p_user;
  -- The store transaction stays, without its owner: a later sync must not pay the same purchase again.
  update private.coin_purchases set owner = null where owner = p_user;
  delete from private.ad_tickets where owner = p_user;
  delete from private.shop_owned where owner = p_user;
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

/* ---------- Grants as in 20261226000000_rewarded_ads.sql ---------- */

revoke all on table private.ad_tickets, private.coin_multipliers from public, anon, authenticated;
revoke all on function private.ads_on_day(uuid, date) from public, anon, authenticated;
revoke all on function public.ad_offer(), public.ad_ticket(text), public.ad_status(uuid) from public, anon;
grant execute on function public.ad_offer(), public.ad_ticket(text), public.ad_status(uuid) to authenticated;
