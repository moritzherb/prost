-- Rewarded ads and the Wheel of Luck (docs/PHASE5_ECONOMY.md 5.7). Not applied anywhere yet.
--
-- A rewarded ad pays only after AdMob confirms it on its server-side verification callback
-- (supabase/functions/admob-ssv). The phone asks for a ticket first; the ticket says what the ad
-- will pay, AdMob carries its id back in custom_data, and the Edge Function hands the signed
-- callback to public.ad_reward. The phone never says that an ad was watched or what it earned.
--
-- The wheel is rolled on the server when the ad is confirmed (approved odds: x1 40 %, x2 30 %,
-- x3 20 %, x5 10 %). The roll is stored on the ticket and the phone only reads it, so a spin
-- cannot be repeated. A multiplier above x1 waits for the next game that pays game coins,
-- multiplies only that game's base coins (paid as a separate "wheel" ledger row), is used once
-- and does not stack.
--
-- Everything is off until the open decisions are made (E1 to E4): ad_rules starts empty, and
-- ad_ticket refuses while a value it needs is missing.

/* ---------- Rules ---------- */

create table private.ad_rules (
  id boolean primary key default true check (id),
  -- E1: Dice Coins for one rewarded ad.
  ad_coins int check (ad_coins > 0),
  -- E2: rewarded ads a game day (both kinds together), and the wait between two.
  daily_limit int check (daily_limit > 0),
  cooldown_seconds int check (cooldown_seconds >= 0),
  -- E3: the wheel is offered as a rewarded ad's prize instead of the fixed coins.
  wheel boolean not null default false,
  -- E4: how long a won multiplier waits for a game.
  multiplier_hours int check (multiplier_hours > 0),
  -- How long a ticket waits for AdMob's confirmation (the ad plus the callback).
  ticket_minutes int not null default 60 check (ticket_minutes between 5 and 1440)
);
insert into private.ad_rules default values;

create table private.wheel_odds (
  multiplier int primary key check (multiplier between 1 and 10),
  weight int not null check (weight > 0)
);
insert into private.wheel_odds (multiplier, weight) values (1, 40), (2, 30), (3, 20), (5, 10);

/* ---------- Tickets and multipliers ---------- */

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

-- Ad coins and wheel bonuses in the ledger.
alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel'));

/* ---------- The wheel ---------- */

-- One spin with the approved weights, from the server's strong random source (gen_random_uuid's
-- first 32 bits are random). The modulo bias over 2^32 is below one in forty million.
create function private.wheel_spin()
returns int
language plpgsql
volatile
set search_path = ''
as $$
declare
  total int;
  roll bigint;
  o record;
begin
  select sum(weight) into total from private.wheel_odds;
  roll := ('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint % total;
  for o in select multiplier, weight from private.wheel_odds order by multiplier loop
    if roll < o.weight then return o.multiplier; end if;
    roll := roll - o.weight;
  end loop;
  return 1;
end;
$$;

-- Rewarded ads counted on a game day (paid or refused for the limit: each was a watched ad).
create function private.ads_on_day(p_owner uuid, p_day date)
returns int
language sql
stable
set search_path = ''
as $$ select count(*)::int from private.ad_tickets where owner = p_owner and game_day = p_day and coalesce(refused, '') <> 'expired' $$;

/* ---------- For the app ---------- */

-- What the player can do now: the coins an ad pays (null: off), whether the wheel is offered, ads
-- left today, when the next may start, a waiting multiplier, and the wheel's odds.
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
create function public.ad_reward(p_ticket uuid, p_user uuid, p_transaction text)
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

/* ---------- Game coins with a multiplier ---------- */

-- As in 20261224000000_dice_coins.sql, plus: a waiting multiplier is used by the first game that
-- pays game coins, and pays (multiplier - 1) x the base as a separate 'wheel' row. The day bonus
-- is never multiplied.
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

/* ---------- Merge and deletion ---------- */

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
  delete from private.ad_tickets where owner = p_user;
  delete from private.shop_owned where owner = p_user;
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

/* ---------- Grants ---------- */

revoke all on table private.ad_rules, private.wheel_odds, private.ad_tickets, private.coin_multipliers from public, anon, authenticated;
revoke all on function private.wheel_spin(), private.ads_on_day(uuid, date) from public, anon, authenticated;
revoke all on function public.ad_offer(), public.ad_ticket(text), public.ad_status(uuid) from public, anon;
grant execute on function public.ad_offer(), public.ad_ticket(text), public.ad_status(uuid) to authenticated;
revoke all on function public.ad_reward(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ad_reward(uuid, uuid, text) to service_role;
