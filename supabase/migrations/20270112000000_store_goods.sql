-- What the Store sells for Dice (docs/PHASE5_ECONOMY.md, "Everything in the Store for Dice"): every
-- look that isn't free, and the Premium modes of each game as one pack. Until now
-- private.shop_items was empty. The prices are the categories' (approved in E8), with one new
-- category, 'look', for the kinds of looks that had none.
--
-- Which looks Premium has too is the app's business (src/premium/cosmetics.ts, src/premium/catalog.ts);
-- shop_buy, merging and deleting work for any item and don't change.

insert into private.shop_prices (category, price) values ('look', 500);

insert into private.shop_items (id, category) values
  ('card-back.neon', 'card_back'),
  ('card-back.velvet', 'card_back'),
  ('card-back.gold', 'card_back'),
  ('card-back.night', 'card_back'),
  ('talk-card.neon', 'card_collection'),
  ('talk-card.paper', 'card_collection'),
  ('talk-card.gold', 'card_collection'),
  ('fantasy.dark', 'card_collection'),
  ('fantasy.elemental', 'card_collection'),
  ('fantasy.medieval', 'card_collection'),
  ('table.felt', 'table_theme'),
  ('table.velvet', 'table_theme'),
  ('table.bar', 'table_theme'),
  ('table.midnight-table', 'table_theme'),
  ('box.ebony', 'board_theme'),
  ('box.cherry', 'board_theme'),
  ('box.oak', 'board_theme'),
  ('ttt.neon', 'board_theme'),
  ('ttt.wood', 'board_theme'),
  ('ttt.minimal', 'board_theme'),
  ('ttt.dark', 'board_theme'),
  ('party-world.neon', 'board_theme'),
  ('party-world.sunset', 'board_theme'),
  ('party-world.forest', 'board_theme'),
  ('race-track.turf', 'board_theme'),
  ('race-track.circuit', 'board_theme'),
  ('race-track.park', 'board_theme'),
  ('dice.ruby', 'look'),
  ('dice.jade', 'look'),
  ('dice.midnight', 'look'),
  ('throw.cow', 'look'),
  ('throw.duck', 'look'),
  ('throw.frog', 'look'),
  ('wheel.neon', 'look'),
  ('wheel.gold', 'look'),
  ('wheel.candy', 'look'),
  ('quiz.neon', 'look'),
  ('quiz.retro', 'look'),
  ('quiz.gold', 'look'),
  ('reveal.spin', 'look'),
  ('reveal.drop', 'look'),
  ('reveal.zoom', 'look'),
  ('race-figure.horses', 'look'),
  ('race-figure.cars', 'look'),
  ('race-figure.dogs', 'look'),
  ('race-figure.cats', 'look'),
  ('race-show.sportscaster', 'look'),
  ('race-show.posh', 'look'),
  ('race-show.arcade', 'look'),
  -- A game's modes, by how many there are: one, two, three or more.
  ('modes.klatschen', 'pack_small'),
  ('modes.spin-bottle', 'pack_small'),
  ('modes.hose-runter', 'pack_small'),
  ('modes.five-thousand', 'pack_standard'),
  ('modes.maexchen', 'pack_standard'),
  ('modes.schweinerei', 'pack_standard'),
  ('modes.kings-cup', 'pack_standard'),
  ('modes.fuck-the-dealer', 'pack_standard'),
  ('modes.palace', 'pack_standard'),
  ('modes.president', 'pack_standard'),
  ('modes.arschloch', 'pack_standard'),
  ('modes.speed', 'pack_standard'),
  ('modes.rat-screw', 'pack_standard'),
  ('modes.princess-treatment', 'pack_standard'),
  ('modes.ten-but', 'pack_standard'),
  ('modes.spellbound', 'pack_standard'),
  ('modes.number-flip', 'pack_large'),
  ('modes.bus-driver', 'pack_large'),
  ('modes.horse-race', 'pack_large'),
  ('modes.trash', 'pack_large'),
  ('modes.color-clash', 'pack_large'),
  ('modes.who-drinks', 'pack_large'),
  ('modes.beat-the-deck', 'pack_large'),
  ('modes.accordion', 'pack_large'),
  ('modes.mega-ttt', 'pack_large'),
  ('modes.vierer', 'pack_large'),
  ('modes.pub-quiz', 'pack_large'),
  ('modes.party', 'pack_large');

-- As in 20261201000000_premium.sql, and now also for who bought the game's modes: sharing a challenge
-- or a deck is part of them. Rights stay as they are.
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
  if not private.has_entitlement(me, 'premium') and not exists (select 1 from private.shop_owned where owner = me and item = 'modes.' || p_game) then
    raise exception 'premium only' using errcode = '42501';
  end if;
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
