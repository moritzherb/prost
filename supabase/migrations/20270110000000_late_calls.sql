-- Calls that arrive late: while a guest's data moves into an account or is deleted, or after it.
--
--   * A store purchase reported after the merge was paid to the emptied guest, and the transaction then
--     counted as paid, so the account never got its coins. private.merged_guests now remembers which
--     account a guest became.
--   * A shop purchase or store purchase during the merge left a ledger row without a wallet, and the
--     shop item was not paid for. A refund and a merge could deadlock. All of them now take the
--     player's lock first, as finishing a game, claiming a challenge and account_merge do.
--   * Two phones of an account syncing at once could commit their revisions out of order, and a phone
--     that pulled in between missed a change for good. One push at a time now.
--   * A game that ended while its player deleted their data left its rows behind. Deleting waits now.
--
-- No amount, price or limit changes, and no existing row. Merges from before this migration are not in
-- the new table. Needs 20270107000000_reward_claims.sql.

create table private.merged_guests (
  guest uuid primary key,
  account uuid not null,
  merged_at timestamptz not null default now()
);
create index merged_guests_account on private.merged_guests (account);
revoke all on table private.merged_guests from public, anon, authenticated;

-- The functions below keep their grants. Each is as in the file named, but for what is said above.

-- From 20270107000000_reward_claims.sql. It also remembers the guest.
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
  -- What the stores still report for the guest goes to the account (coin_purchases_record).
  insert into private.merged_guests (guest, account) values (p_guest, p_account)
    on conflict (guest) do update set account = excluded.account, merged_at = now();
  -- Both wallets, in a fixed order.
  insert into private.coin_wallets (owner) values (p_guest), (p_account) on conflict do nothing;
  perform 1 from private.coin_wallets where owner in (p_guest, p_account) order by owner for update;

  -- Rewards nobody collected yet are paid now, to each wallet: a sign-in never costs one, and the
  -- rows below then reconcile like any other coins (the same room game, the same day's bonus).
  perform private.reward_pay(x.owner, x.session) from private.game_rewards x where x.owner in (p_guest, p_account);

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

-- From 20270107000000_reward_claims.sql. It also forgets which guests the account was.
create or replace function private.delete_economy(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from private.merged_guests where account = p_user;
  update private.coin_purchases set owner = null where owner = p_user;
  update private.coin_refunds set owner = null where owner = p_user;
  update private.merge_reviews set account = null where account = p_user;
  update private.merge_reviews set guest = null where guest = p_user;
  delete from private.ad_tickets where owner = p_user;
  delete from private.ad_coin_tickets where owner = p_user;
  delete from private.shop_owned where owner = p_user;
  delete from private.game_rewards where owner = p_user;
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

-- From 20261228000000_economy_corrections.sql.
create or replace function public.coin_purchases_record(p_user uuid, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid := p_user;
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
  -- A guest that became an account: the coins are the account's. A merge under way holds the guest's
  -- lock, so ask again once it is ours.
  who := coalesce((select m.account from private.merged_guests m where m.guest = p_user), p_user);
  perform private.lock_xp(who);
  if who = p_user then
    select m.account into who from private.merged_guests m where m.guest = p_user;
    if found then perform private.lock_xp(who); else who := p_user; end if;
  end if;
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
        txn, who, pack.product, pack.coins,
        case when (r ->> 'store') ~ '^[a-z_]{1,32}$' then r ->> 'store' end,
        sandbox,
        case when jsonb_typeof(r -> 'purchased_at') = 'string' and (r ->> 'purchased_at') ~ '^\d{4}-\d{2}-\d{2}T' then (r ->> 'purchased_at')::timestamptz end,
        case when pays then now() end
      )
      on conflict (transaction) do nothing;
    if found and pays then
      perform private.coin_post(who, 'iap:' || txn, 'iap', pack.coins);
      paid := paid + pack.coins;
    end if;
  end loop;
  return paid;
end;
$$;

-- From 20261228000000_economy_corrections.sql.
create or replace function public.coin_refund_record(p_transaction text, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p private.coin_purchases;
  who uuid;
  held uuid;
  bal int;
  earned int;
  others int;
  take int;
  why text := case when p_reason ~ '^[A-Z_]{1,40}$' then p_reason end;
  st text;
begin
  if p_transaction is null or p_transaction !~ '^[A-Za-z0-9._:-]{1,128}$' then raise exception 'bad transaction' using errcode = '22023'; end if;
  -- The player's lock before the purchase's row, as a merge takes them. While waiting for it the
  -- purchase can move to another account.
  loop
    select c.owner into who from private.coin_purchases c where c.transaction = p_transaction;
    exit when who is null or who = held;
    perform private.lock_xp(who);
    held := who;
  end loop;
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

-- From 20261225000000_shop.sql.
create or replace function public.shop_buy(p_item text)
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
  perform private.lock_xp(me);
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

-- From 20261221000000_account_sync.sql.
create or replace function public.sync_push(p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c jsonb;
  k text;
  v text;
  base bigint;
  cur private.account_data;
  out jsonb := '[]'::jsonb;
  r bigint;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.is_permanent(me) then raise exception 'needs an account' using errcode = 'P0003'; end if;
  -- One push at a time: revisions become visible in the order they were given out. Otherwise a phone
  -- that pulls between two of them misses the lower one for good.
  perform private.lock_xp(me);
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 100 then raise exception 'bad changes' using errcode = '22023'; end if;
  for c in select * from jsonb_array_elements(p_changes) loop
    k := c->>'key';
    v := c->>'value';
    base := coalesce((c->>'base')::bigint, 0);
    if k is null or k !~ '^prost:[A-Za-z0-9:@._-]{1,80}$' then raise exception 'bad key' using errcode = '22023'; end if;
    select * into cur from private.account_data d where d.owner = me and d.key = k for update;
    if found and cur.rev <> base then
      out := out || jsonb_build_object('key', k, 'ok', false, 'rev', cur.rev, 'value', cur.value);
      continue;
    end if;
    if not found and v is null then
      out := out || jsonb_build_object('key', k, 'ok', true, 'rev', 0); -- deleting what the server never had
      continue;
    end if;
    r := null;
    insert into private.account_data as d (owner, key, value) values (me, k, v)
      on conflict (owner, key) do update set value = excluded.value, rev = nextval('private.account_data_rev'), updated_at = now()
        where d.rev = base -- another phone inserted it between our check and now: theirs stays
      returning d.rev into r;
    if r is null then
      select * into cur from private.account_data d where d.owner = me and d.key = k;
      out := out || jsonb_build_object('key', k, 'ok', false, 'rev', cur.rev, 'value', cur.value);
    else
      out := out || jsonb_build_object('key', k, 'ok', true, 'rev', r);
    end if;
  end loop;
  if (select count(*) from private.account_data where owner = me) > 400
     or (select coalesce(sum(octet_length(value)), 0) from private.account_data where owner = me) > 5242880 then
    raise exception 'too much synced data' using errcode = '54000';
  end if;
  return out;
end;
$$;

-- From 20261218000000_accounts.sql.
create or replace function public.account_delete(p_user uuid, p_confirm text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected text;
begin
  if p_user is null then return false; end if;
  perform private.lock_xp(p_user);
  select coalesce(
    (select p.username from public.account_profiles p where p.user_id = p_user),
    (select u.email from auth.users u where u.id = p_user)
  ) into expected;
  if expected is null or lower(trim(coalesce(p_confirm, ''))) <> lower(expected) then return false; end if;
  perform private.delete_data(p_user);
  return true;
end;
$$;

-- From 20261218000000_accounts.sql.
create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return; end if;
  perform private.lock_xp(auth.uid());
  perform private.delete_data(auth.uid());
end;
$$;
