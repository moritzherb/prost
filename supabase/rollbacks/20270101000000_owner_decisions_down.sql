-- Rollback of supabase/migrations/20270101000000_owner_decisions.sql. Run by hand, never on a live
-- database without a backup. It refuses (55000) once the migration's records exist: a paid
-- standalone ad, a merge reconciliation or review, an administrator's decision, or an administrator.
-- Restores the 100 session opens a day, the x1 wheel, game-day challenge periods without rotation
-- and the earlier merge.
do $$
begin
  if exists (select 1 from private.ad_coin_tickets)
    or exists (select 1 from private.merge_reviews)
    or exists (select 1 from private.admins)
    or exists (select 1 from private.coin_refunds where decision is not null or reviewed_by is not null)
    or exists (select 1 from private.coin_ledger where kind = 'reconcile' or source like 'adcoins:%')
  then
    raise exception 'owner decisions are in use: standalone ads, merge reviews or administrator records exist' using errcode = '55000';
  end if;
end;
$$;

drop function public.admin_review_resolve(text, text, text);
drop function public.admin_economy_reviews(boolean);
drop view private.economy_reviews;
drop function private.is_admin(uuid);
drop table private.admins;
drop table private.merge_reviews;
alter table private.coin_refunds drop column reviewed_by, drop column decision;

drop function public.ad_coins_status(uuid);
drop function public.ad_coins_ticket();
drop function public.ad_coins_offer();
drop function private.ad_coin_ticket_json(private.ad_coin_tickets);
drop function private.coin_ads_paid(uuid, date);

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

drop table private.ad_coin_tickets;
alter table private.ad_rules drop column standalone_coins, drop column standalone_daily;
drop function private.utc_today();

alter table private.ad_tickets drop constraint ad_tickets_no_x1;
delete from private.wheel_odds;
alter table private.wheel_odds drop constraint wheel_odds_multiplier_check;
alter table private.wheel_odds add constraint wheel_odds_multiplier_check check (multiplier between 1 and 10);
insert into private.wheel_odds (multiplier, weight) values (1, 40), (2, 30), (3, 20), (5, 10);

drop function private.challenge_pick(text, date);
delete from private.challenges where id in ('daily-games-3', 'daily-tried-2', 'daily-long-1', 'daily-room-1',
  'weekly-games-15', 'weekly-tried-5', 'weekly-long-3', 'weekly-room-5', 'weekly-wins-2');
alter table private.challenge_rules drop column enabled;

update private.achievements set provisional = true where id in ('games-500', 'games-1000', 'verified-account');

alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check
  check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap', 'revoke', 'achievement', 'challenge'));

alter table private.purchase_settings drop constraint purchase_settings_no_sandbox_in_production, drop column environment;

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
  if (select count(*) from private.game_sessions where host = me and opened_at > now() - interval '1 day') >= 100 then
    raise exception 'too many sessions' using errcode = '54000';
  end if;
  update private.game_sessions set abandoned = true where host = me and finished_at is null and not abandoned;
  perform private.leave_open_seats(me, null);
  insert into private.game_sessions (host, game, season, room, started_at)
  values (me, p_game, private.current_season(), coalesce(p_room, false), case when coalesce(p_room, false) then null else now() end)
  returning game_sessions.id into id;
  insert into private.session_seats (session, account) values (id, me);
  return id;
end;
$$;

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
  roll := ('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint % total;
  for o in select multiplier, weight from private.wheel_odds order by multiplier loop
    if roll < o.weight then return o.multiplier; end if;
    roll := roll - o.weight;
  end loop;
  return 1;
end;
$$;

create or replace function private.challenge_period(p_period text, p_day date)
returns table (key text, first_day date, last_day date)
language sql
immutable
set search_path = ''
as $$
  select case when p_period = 'daily' then to_char(p_day, 'YYYY-MM-DD') else 'w' || to_char(date_trunc('week', p_day)::date, 'YYYY-MM-DD') end,
    case when p_period = 'daily' then p_day else date_trunc('week', p_day)::date end,
    case when p_period = 'daily' then p_day else date_trunc('week', p_day)::date + 6 end
$$;

create or replace function private.challenge_progress(p_owner uuid, p_metric text, p_first date, p_last date)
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

create or replace function public.challenges_mine()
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
