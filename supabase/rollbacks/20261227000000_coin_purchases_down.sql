-- Rollback of 20261227000000_coin_purchases.sql. Bought coins leave the ledger and every wallet is
-- summed again from what is left. Run it only before coin packages are on sale: afterwards it takes
-- paid coins away.

-- As in 20261226000000_rewarded_ads.sql.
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

-- As in 20261226000000_rewarded_ads.sql.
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

drop function public.coin_purchases_record(uuid, jsonb);
drop function public.coin_packages();

delete from private.coin_ledger where kind = 'iap';
-- Never below zero: coins bought and already spent are simply gone.
update private.coin_wallets w set balance = greatest(coalesce((select sum(amount) from private.coin_ledger l where l.owner = w.owner), 0), 0), updated_at = now();
alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel'));

drop table private.coin_purchases;
drop table private.coin_packages;
