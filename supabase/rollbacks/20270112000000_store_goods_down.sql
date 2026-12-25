-- Rollback of supabase/migrations/20270112000000_store_goods.sql. Run by hand, never on a live database without a
-- backup. Refuses once somebody bought one of the goods: they paid for it with their Dice. To stop
-- selling something then, set private.shop_items.active to false; whoever has it keeps it. One
-- transaction: any error, and nothing has changed.

begin;
-- Give up rather than keep players waiting; nothing has changed then, run it again.
set local lock_timeout = '2s';
-- A purchase under way ends first, and is then seen below.
lock table private.shop_owned, private.shop_items in access exclusive mode;

do $$
begin
  if exists (select 1 from private.shop_owned) then
    raise exception 'something from the Store was bought already; set active = false instead' using errcode = '55000';
  end if;
end;
$$;

delete from private.shop_items;
delete from private.shop_prices where category = 'look';

-- As in 20261201000000_premium.sql.
create or replace function public.share_content(p_game text, p_kind text, p_version int, p_name text, p_data jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_code text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.has_entitlement(me, 'premium') then raise exception 'premium only' using errcode = '42501'; end if;
  if (select count(*) from public.shared_content where owner = me) >= 200 then
    raise exception 'too much shared' using errcode = '54000';
  end if;
  loop
    new_code := public.random_code(6);
    begin
      insert into public.shared_content (code, owner, game, kind, version, name, data)
      values (new_code, me, p_game, p_kind, p_version, left(coalesce(nullif(trim(p_name), ''), 'Preset'), 40), p_data);
      return new_code;
    exception when unique_violation then
      -- That code is taken: draw another.
    end;
  end loop;
end;
$$;

commit;
