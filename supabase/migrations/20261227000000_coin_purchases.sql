-- Dice Coin packages bought through RevenueCat (docs/PHASE5_ECONOMY.md 5.8). Not applied anywhere yet.
--
-- Approved packages: 500 coins for EUR 0.99, 1,500 for 2.99, 4,000 for 5.99, 10,000 for 12.99. The
-- prices live in the stores; the server only knows which product pays how many coins. The product
-- ids are E12: prost_coins_500, prost_coins_1500, prost_coins_4000, prost_coins_10000 until decided
-- otherwise (one row each in private.coin_packages).
--
-- Coins are paid only from RevenueCat's own record of the purchase: the Edge Functions
-- (revenuecat-webhook, sync-entitlements) re-read the customer from RevenueCat's REST API and pass
-- its non-subscription transactions to public.coin_purchases_record. The phone never reports a
-- purchase. Each store transaction pays once in the whole database, whichever account later sees it
-- (a restore on another account, a transfer, a merge, a deleted account syncing again).
--
-- Premium grants no coins: entitlements and coin packages are separate paths.

/* ---------- Packages and purchases ---------- */

create table private.coin_packages (
  product text primary key check (product ~ '^[a-z0-9._]{1,100}$'),
  coins int not null check (coins > 0),
  active boolean not null default true
);
insert into private.coin_packages (product, coins) values
  ('prost_coins_500', 500),
  ('prost_coins_1500', 1500),
  ('prost_coins_4000', 4000),
  ('prost_coins_10000', 10000);

-- One row per store transaction ever paid. The owner is cleared when its data is deleted; the row
-- stays so the same transaction can never pay again.
create table private.coin_purchases (
  transaction text primary key check (transaction ~ '^[A-Za-z0-9._:-]{1,128}$'),
  owner uuid,
  product text not null,
  coins int not null check (coins > 0),
  store text check (store ~ '^[a-z_]{1,32}$'),
  sandbox boolean not null default false,
  purchased_at timestamptz,
  credited_at timestamptz not null default now()
);
create index coin_purchases_owner on private.coin_purchases (owner) where owner is not null;

alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap'));

/* ---------- Paying a purchase ---------- */

-- Called by the Edge Functions (service role) with what RevenueCat lists for the user:
-- [{product, transaction, store, sandbox, purchased_at}, ...]. Unknown products and malformed rows
-- are skipped; a transaction already paid (to anyone) pays nothing. Returns the coins paid now.
create function public.coin_purchases_record(p_user uuid, p_rows jsonb)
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

-- What each package pays, for the app to show beside the store's price.
create function public.coin_packages()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('product', product, 'coins', coins) order by coins), '[]'::jsonb)
  from private.coin_packages where active;
$$;

/* ---------- Merge and deletion ---------- */

-- As in 20261226000000_rewarded_ads.sql, plus the purchase records.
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

-- As in 20261226000000_rewarded_ads.sql, plus the purchase records (kept without their owner).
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

/* ---------- Grants ---------- */

revoke all on table private.coin_packages, private.coin_purchases from public, anon, authenticated;
revoke all on function public.coin_purchases_record(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.coin_purchases_record(uuid, jsonb) to service_role;
revoke all on function public.coin_packages() from public, anon;
grant execute on function public.coin_packages() to authenticated;
