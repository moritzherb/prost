-- The owner's final Phase 5 decisions (docs/PHASE5_ECONOMY.md, "Final owner decisions").
-- Not applied anywhere. Rollback: supabase/rollbacks/20270101000000_owner_decisions_down.sql.
--
--   Sessions    No daily limit on game sessions: session_open no longer counts opens. The other
--               protections stay (one open session per account, server clock, minimum length,
--               normal end, one result per seat).
--   Wheel       Only x2 50 %, x3 30 %, x5 20 %. x1 can no longer be stored or rolled.
--   Coins ad    A standalone rewarded ad, separate from the post-game wheel: its own tickets, at
--               most 3 paid ads per account and UTC day (00:00 UTC reset), counted when AdMob's
--               verified callback arrives, under the account's wallet lock. The amount is
--               ad_rules.standalone_coins, empty until the owner sets it; while it is empty the
--               offer is off. The post-game wheel stays unlimited.
--   Challenges  Periods follow UTC: a day from 00:00 UTC, a week Monday to Sunday. One daily and
--               one weekly challenge a period, taken in turn from a provisional pool, all off until
--               challenge_rules.enabled is set.
--   Achievements  The approved rewards for games-500, games-1000 and verified-account are no longer
--               provisional.
--   Refunds     Administrators (private.admins) see flagged cases in private.economy_reviews or via
--               admin_economy_reviews() and record a decision once. Nothing moves coins there.
--   Merges      When a guest and the account both claimed the same challenge in the same period,
--               both claim rows stay, the guest's duplicate is reversed as far as it is still
--               unspent, and the rest is flagged for review. Never below zero, never other coins.
--   Sandbox     purchase_settings.environment: credit_sandbox can only be on outside production.

/* ---------- No daily session limit ---------- */

-- As in 20261210000000_verified_sessions.sql, without the 100 opens a day.
create or replace function public.session_open(p_game text, p_room boolean)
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
  update private.game_sessions set abandoned = true where host = me and finished_at is null and not abandoned;
  perform private.leave_open_seats(me, null);
  insert into private.game_sessions (host, game, season, room, started_at)
  values (me, p_game, private.current_season(), coalesce(p_room, false), case when coalesce(p_room, false) then null else now() end)
  returning game_sessions.id into id;
  insert into private.session_seats (session, account) values (id, me);
  return id;
end;
$$;

/* ---------- Wheel of Luck: x2, x3, x5 ---------- */

delete from private.wheel_odds;
alter table private.wheel_odds drop constraint wheel_odds_multiplier_check;
alter table private.wheel_odds add constraint wheel_odds_multiplier_check check (multiplier between 2 and 10);
insert into private.wheel_odds (multiplier, weight) values (2, 50), (3, 30), (5, 20);
-- New tickets never hold x1 (tickets written before this migration are left as they are).
alter table private.ad_tickets add constraint ad_tickets_no_x1 check (multiplier >= 2) not valid;

-- A roll over private.wheel_odds. With no odds there is no roll (never a silent x1).
create or replace function private.wheel_spin()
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
  if coalesce(total, 0) <= 0 then raise exception 'no wheel odds' using errcode = '55000'; end if;
  roll := ('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint % total;
  for o in select multiplier, weight from private.wheel_odds order by multiplier loop
    if roll < o.weight then return o.multiplier; end if;
    roll := roll - o.weight;
  end loop;
  raise exception 'no wheel odds' using errcode = '55000';
end;
$$;

/* ---------- Standalone coins ad: 3 a UTC day ---------- */

alter table private.ad_rules
  -- Dice Coins for one standalone ad: the owner's amount; empty keeps the offer off.
  add column standalone_coins int check (standalone_coins > 0),
  -- Paid standalone ads per account and UTC day.
  add column standalone_daily int not null default 3 check (standalone_daily between 1 and 100);

create table private.ad_coin_tickets (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  -- The amount the offer showed; paid as shown even if the rule changes.
  coins int not null check (coins > 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- Set once, by ad_reward.
  rewarded_at timestamptz,
  transaction_id text unique check (transaction_id ~ '^[A-Za-z0-9._:-]{1,128}$'),
  -- The UTC day a paid ad counts on.
  utc_day date,
  -- Confirmed but not paid: too late, or the day's ads were used up.
  refused text check (refused in ('expired', 'limit'))
);
create index ad_coin_tickets_owner_day on private.ad_coin_tickets (owner, utc_day) where refused is null and rewarded_at is not null;

create function private.utc_today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'UTC')::date $$;

-- Paid standalone ads of an account on a UTC day.
create function private.coin_ads_paid(p_owner uuid, p_day date)
returns int
language sql
stable
set search_path = ''
as $$
  select count(*)::int from private.ad_coin_tickets
  where owner = p_owner and utc_day = p_day and rewarded_at is not null and refused is null
$$;

create function private.ad_coin_ticket_json(t private.ad_coin_tickets)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ticket', t.id, 'coins', t.coins, 'expires_at', t.expires_at, 'confirmed', t.rewarded_at is not null, 'refused', t.refused,
    'balance', coalesce((select balance from private.coin_wallets where owner = t.owner), 0)
  )
$$;

-- What the standalone offer is today: on or off, the amount, ads left and when they come back.
create function public.ad_coins_offer()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r private.ad_rules;
  used int;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.ad_rules;
  used := private.coin_ads_paid(me, private.utc_today());
  return jsonb_build_object(
    'enabled', r.enabled and r.standalone_coins is not null,
    'coins', r.standalone_coins,
    'limit', r.standalone_daily,
    'left', greatest(r.standalone_daily - used, 0),
    'resets_at', (private.utc_today() + 1)::timestamp at time zone 'UTC'
  );
end;
$$;

-- Opens a standalone ad. An open ticket is handed out again. Refused while the offer is off
-- (55000) and when today's ads are used up (54000). The limit is checked again when AdMob confirms.
create function public.ad_coins_ticket()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r private.ad_rules;
  t private.ad_coin_tickets;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.ad_rules;
  if not r.enabled or r.standalone_coins is null then raise exception 'coins ad is off' using errcode = '55000'; end if;
  insert into private.coin_wallets (owner) values (me) on conflict do nothing;
  perform 1 from private.coin_wallets where owner = me for update;
  if private.coin_ads_paid(me, private.utc_today()) >= r.standalone_daily then
    raise exception 'no ads left today' using errcode = '54000';
  end if;
  select * into t from private.ad_coin_tickets where owner = me and rewarded_at is null and expires_at > now() order by created_at limit 1;
  if t.id is null then
    insert into private.ad_coin_tickets (owner, coins, expires_at)
      values (me, r.standalone_coins, now() + make_interval(mins => r.ticket_minutes))
      returning * into t;
  end if;
  return private.ad_coin_ticket_json(t);
end;
$$;

create function public.ad_coins_status(p_ticket uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  t private.ad_coin_tickets;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into t from private.ad_coin_tickets where id = p_ticket and owner = me;
  if t.id is null then raise exception 'no such ticket' using errcode = 'P0002'; end if;
  return private.ad_coin_ticket_json(t);
end;
$$;

-- AdMob confirmed an ad (admob-ssv checked Google's signature). The ticket says which system it
-- belongs to. Post-game wheel: pays wheel:<ticket> = base x (multiplier - 1), no limit. Standalone:
-- pays adcoins:<ticket> while the account has paid ads left on this UTC day, else 'limit'.
-- Nothing pays for 'unknown', 'mismatch', 'duplicate' or 'expired'. Same signature as before, so
-- admob-ssv is unchanged.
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
  if private.coin_ads_paid(c.owner, today) >= (select standalone_daily from private.ad_rules) then
    update private.ad_coin_tickets set rewarded_at = now(), transaction_id = p_transaction, refused = 'limit' where id = c.id;
    return 'limit';
  end if;
  update private.ad_coin_tickets set rewarded_at = now(), transaction_id = p_transaction, utc_day = today where id = c.id;
  perform private.coin_post(c.owner, 'adcoins:' || c.id::text, 'ad', c.coins, private.game_day(now()));
  return 'rewarded';
end;
$$;

/* ---------- Challenges: UTC periods, one a period, provisional pool ---------- */

alter table private.challenge_rules add column enabled boolean not null default false;

-- The period that contains a UTC date: its key (part of the ledger source) and its days.
create or replace function private.challenge_period(p_period text, p_day date)
returns table (key text, first_day date, last_day date)
language sql
immutable
set search_path = ''
as $$
  -- The Monday of the week by ISO weekday, so the session's time zone plays no part.
  with m as (select p_day - (extract(isodow from p_day)::int - 1) as monday)
  select case when p_period = 'daily' then to_char(p_day, 'YYYY-MM-DD') else 'w' || to_char(m.monday, 'YYYY-MM-DD') end,
    case when p_period = 'daily' then p_day else m.monday end,
    case when p_period = 'daily' then p_day else m.monday + 6 end
  from m
$$;

-- How far an account is on a metric between two UTC dates, from verified records only.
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

-- The one challenge of a period: the active ones of that kind in turn, by id.
create function private.challenge_pick(p_period text, p_first date)
returns text
language sql
stable
set search_path = ''
as $$
  with pool as (select id, row_number() over (order by id) - 1 as n, count(*) over () as total
    from private.challenges where active and period = p_period)
  select id from pool
  where n = (case when p_period = 'daily' then p_first - date '2027-01-01' else (p_first - date '2026-12-28') / 7 end % total + total) % total
$$;

create or replace function public.challenges_mine()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  today date := private.utc_today();
  r private.challenge_rules;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.challenge_rules;
  if not r.enabled then return jsonb_build_object('challenges', '[]'::jsonb); end if;
  return jsonb_build_object('challenges', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'period', c.period, 'metric', c.metric, 'target', c.target,
      'progress', least(private.challenge_progress(me, c.metric, p.first_day, p.last_day), c.target),
      'coins', case c.period when 'daily' then r.daily_coins else r.weekly_coins end,
      'claimed', exists (select 1 from private.coin_ledger l where l.owner = me and l.source = 'challenge:' || c.id || ':' || p.key),
      'ends_at', (p.last_day + 1)::timestamp at time zone 'UTC'
    ) order by c.period, c.id)
    from (values ('daily'), ('weekly')) k (period)
    cross join lateral private.challenge_period(k.period, today) p
    join private.challenges c on c.id = private.challenge_pick(k.period, p.first_day)
  ), '[]'::jsonb));
end;
$$;

-- Claims this period's challenge once it is done. A repeat returns claimed false.
--   P0002: challenges are off, or this is not this period's challenge. 22023: not done yet.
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

-- The provisional pool (docs/PHASE5_ECONOMY.md, "Challenges"). Off until challenge_rules.enabled.
insert into private.challenges (id, period, metric, target) values
  ('daily-games-3', 'daily', 'games', 3),
  ('daily-tried-2', 'daily', 'tried', 2),
  ('daily-long-1', 'daily', 'long', 1),
  ('daily-room-1', 'daily', 'room', 1),
  ('weekly-games-15', 'weekly', 'games', 15),
  ('weekly-tried-5', 'weekly', 'tried', 5),
  ('weekly-long-3', 'weekly', 'long', 3),
  ('weekly-room-5', 'weekly', 'room', 5),
  ('weekly-wins-2', 'weekly', 'wins', 2)
on conflict (id) do nothing;

/* ---------- Achievements: approved rewards ---------- */

update private.achievements set provisional = false where id in ('games-500', 'games-1000', 'verified-account');

/* ---------- Administrator review: refunds and merge duplicates ---------- */

-- Who may resolve flagged cases. Rows are added by hand with the service role.
create table private.admins (
  user_id uuid primary key,
  added_at timestamptz not null default now()
);

create function private.is_admin(p_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$ select p_user is not null and exists (select 1 from private.admins where user_id = p_user) $$;

alter table private.coin_refunds
  add column reviewed_by uuid,
  add column decision text check (char_length(decision) between 1 and 1000);

-- A challenge claimed by both a guest and the account in the same period, found at merge.
create table private.merge_reviews (
  id bigint generated always as identity primary key,
  guest uuid,
  account uuid,
  -- The claim's original source (challenge:<id>:<period>); the guest's row is merged:<guest>:<source>.
  source text not null,
  amount int not null check (amount > 0),
  -- Reversed from the merged wallet (reconcile:<guest>:<source>); amount - taken was spent.
  taken int not null check (taken >= 0 and taken <= amount),
  status text not null check (status in ('reversed', 'review')),
  recorded_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  decision text check (char_length(decision) between 1 and 1000),
  unique (guest, source)
);
create index merge_reviews_open on private.merge_reviews (recorded_at) where status = 'review' and reviewed_at is null;

alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check
  check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap', 'revoke', 'achievement', 'challenge', 'reconcile'));

-- Every case an administrator may need to look at, refunds and merge duplicates alike.
create view private.economy_reviews as
  select 'refund'::text as kind, r.transaction as case_id, r.owner, p.product, p.store, p.purchased_at,
    p.coins as purchased_coins, r.coins as refunded_coins, r.taken as deducted, r.coins - r.taken as not_recovered,
    (select coalesce(-sum(l.amount), 0) from private.coin_ledger l
      where l.owner = r.owner and l.kind = 'shop' and l.at >= coalesce(p.purchased_at, p.credited_at))::int as spent_since_purchase,
    coalesce(r.reason, 'REFUND') || case when r.status = 'review' then ': coins already spent' else '' end as reason,
    r.status, r.recorded_at, r.reviewed_at, r.reviewed_by, r.decision
  from private.coin_refunds r join private.coin_purchases p on p.transaction = r.transaction
  union all
  select 'merge', m.id::text, m.account, null, null, null,
    null, m.amount, m.taken, m.amount - m.taken, null,
    'DUPLICATE_CHALLENGE ' || m.source || case when m.status = 'review' then ': coins already spent' else '' end,
    m.status, m.recorded_at, m.reviewed_at, m.reviewed_by, m.decision
  from private.merge_reviews m;

-- For administrators only (42501 otherwise): the cases, open ones first.
create function public.admin_economy_reviews(p_open_only boolean default true)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin(auth.uid()) then raise exception 'administrators only' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(v) order by v.reviewed_at nulls first, v.recorded_at)
    from private.economy_reviews v
    where v.status = 'review' and (not coalesce(p_open_only, true) or v.reviewed_at is null)), '[]'::jsonb);
end;
$$;

-- An administrator records a decision on a flagged case, once ('already_reviewed' after that).
-- It moves no coins and bans nobody: the decision is the record.
create function public.admin_review_resolve(p_kind text, p_case text, p_decision text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  n int;
begin
  if not private.is_admin(me) then raise exception 'administrators only' using errcode = '42501'; end if;
  if p_decision is null or char_length(btrim(p_decision)) not between 1 and 1000 then raise exception 'decision needed' using errcode = '22023'; end if;
  if p_kind = 'refund' then
    if not exists (select 1 from private.coin_refunds where transaction = p_case and status = 'review') then return 'unknown'; end if;
    update private.coin_refunds set reviewed_at = now(), reviewed_by = me, decision = btrim(p_decision)
      where transaction = p_case and status = 'review' and reviewed_at is null;
  elsif p_kind = 'merge' and p_case ~ '^[0-9]{1,18}$' then
    if not exists (select 1 from private.merge_reviews where id = p_case::bigint and status = 'review') then return 'unknown'; end if;
    update private.merge_reviews set reviewed_at = now(), reviewed_by = me, decision = btrim(p_decision)
      where id = p_case::bigint and status = 'review' and reviewed_at is null;
  else
    return 'unknown';
  end if;
  get diagnostics n = row_count;
  return case when n = 1 then 'resolved' else 'already_reviewed' end;
end;
$$;

/* ---------- Merge: duplicate challenge claims ---------- */

-- As in 20261228000000_economy_corrections.sql, plus the challenge reconciliation and the
-- standalone ad tickets. A challenge both claimed in the same period: the account's claim stays,
-- the guest's stays on record as merged:<guest>:<source>, and its coins are taken back as far as
-- the guest still held them, assuming the guest spent the duplicate first (so other coins are
-- never taken). What was spent is flagged in private.merge_reviews.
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

-- As in 20261228000000_economy_corrections.sql, plus the new tickets. Review records keep their
-- case without the deleted account's id.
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

/* ---------- E15: sandbox coins only outside production ---------- */

alter table private.purchase_settings
  add column environment text not null default 'production' check (environment in ('production', 'staging', 'local')),
  add constraint purchase_settings_no_sandbox_in_production check (not credit_sandbox or environment <> 'production');

/* ---------- Grants ---------- */

revoke all on table private.ad_coin_tickets, private.admins, private.merge_reviews, private.economy_reviews from public, anon, authenticated;
revoke all on function private.utc_today(), private.coin_ads_paid(uuid, date), private.ad_coin_ticket_json(private.ad_coin_tickets),
  private.challenge_pick(text, date), private.is_admin(uuid) from public, anon, authenticated;
revoke all on function public.ad_coins_offer(), public.ad_coins_ticket(), public.ad_coins_status(uuid),
  public.admin_economy_reviews(boolean), public.admin_review_resolve(text, text, text) from public, anon;
grant execute on function public.ad_coins_offer(), public.ad_coins_ticket(), public.ad_coins_status(uuid),
  public.admin_economy_reviews(boolean), public.admin_review_resolve(text, text, text) to authenticated;
-- session_open, wheel_spin, ad_reward, the challenge functions and the economy hooks keep their grants (create or replace).
