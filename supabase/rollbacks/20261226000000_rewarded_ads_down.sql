-- Rollback of 20261226000000_rewarded_ads.sql. Ad coins and wheel bonuses leave the ledger and
-- every wallet is summed again from what is left.

create or replace function private.coins_for_play()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r private.coin_rules;
  base int;
  earned int;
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
  perform private.coin_post(new.owner, 'play:' || new.session::text, 'game', coalesce(base, 0), new.game_day);
  perform private.coin_post(new.owner, 'day:' || new.game_day::text, 'day', coalesce(r.first_game_of_day, 0), new.game_day);
  return null;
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

delete from private.coin_ledger where kind in ('ad', 'wheel');
update private.coin_wallets w set balance = coalesce((select sum(amount) from private.coin_ledger l where l.owner = w.owner), 0), updated_at = now();
alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check check (kind in ('game', 'day', 'shop', 'refund'));

drop function public.ad_reward(uuid, uuid, text);
drop function public.ad_status(uuid);
drop function public.ad_ticket(text);
drop function public.ad_offer();
drop function private.ads_on_day(uuid, date);
drop function private.wheel_spin();
drop table private.coin_multipliers;
drop table private.ad_tickets;
drop table private.wheel_odds;
drop table private.ad_rules;
