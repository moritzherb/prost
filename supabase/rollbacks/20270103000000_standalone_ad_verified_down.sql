-- Rollback of supabase/migrations/20270103000000_standalone_ad_verified.sql. Run by hand, never on a
-- live database without a backup. It refuses (55000) once a standalone ad was refused as
-- 'unverified', so that record is never rewritten. Restores the earlier offer, ticket and callback,
-- which let guests use the standalone ad.
do $$
begin
  if exists (select 1 from private.ad_coin_tickets where refused = 'unverified') then
    raise exception 'standalone ads were refused as unverified' using errcode = '55000';
  end if;
end;
$$;

alter table private.ad_coin_tickets drop constraint ad_coin_tickets_refused_check;
alter table private.ad_coin_tickets add constraint ad_coin_tickets_refused_check check (refused in ('expired', 'limit'));

-- As in 20270101000000_owner_decisions.sql.
create or replace function public.ad_coins_offer()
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

-- As in 20270101000000_owner_decisions.sql.
create or replace function public.ad_coins_ticket()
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

-- As in 20270101000000_owner_decisions.sql.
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
