-- Prost Shop (Phase 5.6, docs/PHASE5_ECONOMY.md): looks bought with Dice Coins. The price of an
-- item is its category's price, kept here; the phone names an item and nothing else. Items bought
-- here are owned as shop_item:<id>, which Premium does not cover and the store app can't set.
--
-- The category prices are the approved ones. Which items are for sale is still open (E8): the
-- catalogue starts empty and the owner adds rows to private.shop_items.

/* ---------- Catalogue ---------- */

create table private.shop_prices (
  category text primary key check (category ~ '^[a-z_]{1,32}$'),
  price int not null check (price > 0)
);
insert into private.shop_prices (category, price) values
  ('frame', 250),
  ('avatar', 400),
  ('background', 600),
  ('animated', 1200),
  ('card_back', 300),
  ('card_collection', 800),
  ('deck_theme', 1500),
  ('table_theme', 700),
  ('board_theme', 1000),
  ('full_theme', 1800),
  ('pack_small', 1000),
  ('pack_standard', 2000),
  ('pack_large', 3000);

-- One row per item for sale. Taking an item off sale (active false) keeps it for those who own it.
create table private.shop_items (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  category text not null references private.shop_prices (category),
  active boolean not null default true,
  added_at timestamptz not null default now()
);

-- What each user bought, once per item, at the price paid.
create table private.shop_owned (
  owner uuid not null,
  item text not null references private.shop_items (id),
  price int not null check (price >= 0),
  bought_at timestamptz not null default now(),
  primary key (owner, item)
);

-- Spending and refunds join the ledger's kinds.
alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund'));

/* ---------- Reading ---------- */

-- The items on sale with their prices, and every category's price.
create function public.shop_catalog()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'price', p.price) order by i.category, i.id)
      from private.shop_items i join private.shop_prices p using (category) where i.active
    ), '[]'::jsonb),
    'prices', (select jsonb_object_agg(category, price) from private.shop_prices)
  )
$$;

-- The caller's items.
create function public.shop_mine()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(item order by bought_at, item) from private.shop_owned where owner = me), '[]'::jsonb);
end;
$$;

/* ---------- Buying ---------- */

-- Buys one item at its category's price. The item is the purchase's key: asked twice (a retry, a
-- second phone) it is bought and paid once, and both calls answer with it owned. Refused: unknown
-- or off-sale item (P0002), not enough coins (P0004).
create function public.shop_buy(p_item text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  cost int;
  bal int;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if exists (select 1 from private.shop_owned where owner = me and item = p_item) then
    return jsonb_build_object('item', p_item, 'new', false, 'balance', coalesce((select balance from private.coin_wallets where owner = me), 0));
  end if;
  select p.price into cost from private.shop_items i join private.shop_prices p using (category) where i.id = p_item and i.active;
  if cost is null then raise exception 'not for sale' using errcode = 'P0002'; end if;
  -- Locks the wallet; a second call for the same item waits here and then finds it paid (null).
  bal := private.coin_post(me, 'shop:' || p_item, 'shop', -cost);
  if bal is null then
    return jsonb_build_object('item', p_item, 'new', false, 'balance', (select balance from private.coin_wallets where owner = me));
  end if;
  insert into private.shop_owned (owner, item, price) values (me, p_item, cost);
  return jsonb_build_object('item', p_item, 'new', true, 'price', cost, 'balance', bal);
end;
$$;

/* ---------- Merging and deleting ---------- */

-- merge_economy as in 20261224000000_dice_coins.sql, plus items: an item both own stays one item
-- and the guest's price is paid back to the account (refund:<guest>:<item>).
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
  return jsonb_build_object('coin_rows', n, 'coins', coalesce(bal, 0), 'items', items);
end;
$$;

create or replace function private.delete_economy(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from private.shop_owned where owner = p_user;
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

/* ---------- Grants ---------- */

revoke all on table private.shop_prices, private.shop_items, private.shop_owned from public, anon, authenticated;
revoke all on function public.shop_catalog(), public.shop_mine(), public.shop_buy(text) from public, anon;
grant execute on function public.shop_catalog(), public.shop_mine(), public.shop_buy(text) to authenticated;
