-- Undo 20261225000000_shop.sql. Items bought and their spends and refunds are dropped: each
-- wallet is set back to the sum of the rows left, so coins spent in the shop come back.

create or replace function private.merge_economy(p_guest uuid, p_account uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  n int;
  bal int;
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
  return jsonb_build_object('coin_rows', n, 'coins', coalesce(bal, 0));
end;
$$;

create or replace function private.delete_economy(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

delete from private.coin_ledger where kind in ('shop', 'refund');
update private.coin_wallets w set balance = coalesce((select sum(amount) from private.coin_ledger l where l.owner = w.owner), 0);
alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day'));

drop function if exists public.shop_buy(text);
drop function if exists public.shop_mine();
drop function if exists public.shop_catalog();
drop table if exists private.shop_owned;
drop table if exists private.shop_items;
drop table if exists private.shop_prices;
