do $do$
declare
  a uuid := '09c1b5a5-4bff-4c72-b27f-e6811b66ecfd'; b uuid := '5a5feac0-257e-41c4-a376-bf225e2d2208';
  outsider uuid := '2105e09f-0b37-4cca-82d9-cd70e0fe6e80'; late uuid := 'eb27e1d3-f0a9-425f-8448-a2440ddfaf12';
  lone uuid := gen_random_uuid(); acc uuid := gen_random_uuid(); gst uuid := gen_random_uuid(); own uuid := gen_random_uuid(); friend uuid := gen_random_uuid(); acc2 uuid := gen_random_uuid();
  r jsonb := '[]'; x jsonb; s uuid; u uuid; tk text; n int;
  day constant text := $q$public.challenge_claim('daily-room-1')$q$;
  week constant text := $q$public.challenge_claim('weekly-room-5')$q$;
begin
  set local lock_timeout = '2s';
  set local statement_timeout = '30s';
  if (select environment from private.purchase_settings) <> 'staging' then raise exception 'not staging'; end if;
  if (select enabled from private.challenge_rules) then raise exception 'challenges were on already'; end if;
  -- One call of a phone: as the signed-in player, with the database role the API uses.
  execute $f$create function pg_temp.call(who uuid, q text) returns jsonb language plpgsql as $b$
    declare v jsonb;
    begin
      perform set_config('request.jwt.claim.sub', who::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true), set_config('role', 'authenticated', true);
      execute 'select to_jsonb(' || q || ')' into v;
      perform set_config('role', 'none', true);
      return v;
    exception when others then return jsonb_build_object('err', sqlstate);
    end $b$ $f$;
  execute $f$create function pg_temp.room(who uuid[]) returns uuid language plpgsql as $b$
    declare s uuid; w uuid;
    begin
      s := (pg_temp.call(who[1], $q$public.session_open('speed', true)$q$) #>> '{}')::uuid;
      foreach w in array who[2:] loop perform pg_temp.call(w, format('public.session_join(%L)::text', s)); end loop;
      perform pg_temp.call(who[1], format('public.session_begin(%L)::text', s));
      update private.game_sessions set started_at = started_at - interval '20 minutes' where id = s;
      update private.session_seats set joined_at = joined_at - interval '20 minutes' where session = s;
      foreach w in array who loop perform pg_temp.call(w, format('public.session_finish(%L, true)', s)); end loop;
      return s;
    end $b$ $f$;
  insert into auth.users (id, is_anonymous, email, created_at)
    select v, v not in (acc, acc2), case when v in (acc, acc2) then v || '@example.com' end, now() from unnest(array[lone, acc, gst, own, friend, acc2]) v;

  r := r || jsonb_build_object('challenges off: claim refused', pg_temp.call(a, day)->>'err' = 'P0002');
  update private.challenge_rules set enabled = true;
  update private.challenges set active = (metric = 'room');

  foreach u in array array[a, b] loop
    x := pg_temp.call(u, day);
    r := r || jsonb_build_object('real room of two, claim pays 15', x->>'claimed' = 'true' and x->>'coins' = '15');
    x := pg_temp.call(u, day);
    r := r || jsonb_build_object('claimed again: nothing', x->>'claimed' = 'false');
    select sum(amount) into n from private.coin_ledger where owner = u and kind = 'challenge';
    r := r || jsonb_build_object('ledger holds 15 once', n = 15);
  end loop;
  r := r || jsonb_build_object('weekly refused after one room', pg_temp.call(a, week)->>'err' = '22023');
  foreach u in array array[outsider, late] loop
    r := r || jsonb_build_object('outsider and latecomer refused', pg_temp.call(u, day)->>'err' = '22023');
  end loop;

  for n in 1..5 loop s := pg_temp.room(array[lone]); end loop;
  select count(*) into n from private.plays where owner = lone;
  r := r || jsonb_build_object('five rooms alone are five games', n = 5);
  r := r || jsonb_build_object('but daily and weekly refused', pg_temp.call(lone, day)->>'err' = '22023' and pg_temp.call(lone, week)->>'err' = '22023');

  -- Guest and account both played with a friend and both claimed: one reward after the merge.
  s := pg_temp.room(array[acc, gst, friend]);
  r := r || jsonb_build_object('guest and account both claim', (pg_temp.call(gst, day)->>'claimed') = 'true' and (pg_temp.call(acc, day)->>'claimed') = 'true');
  tk := pg_temp.call(gst, 'public.account_merge_ticket()') #>> '{}';
  x := pg_temp.call(acc, format('public.account_merge(%L)', tk));
  r := r || jsonb_build_object('merge goes through', x->>'err' is null);
  select coalesce(sum(amount), 0) into n from private.coin_ledger where owner = acc and kind in ('challenge', 'reconcile');
  r := r || jsonb_build_object('one reward left after the merge', n = 15);
  r := r || jsonb_build_object('claim after the merge: nothing', (pg_temp.call(acc, day)->>'claimed') = 'false');
  r := r || jsonb_build_object('the emptied guest cannot claim', pg_temp.call(gst, day)->>'err' = '22023');

  -- A room with one's own guest stops counting once they are one player.
  s := pg_temp.room(array[acc2, own]);
  tk := pg_temp.call(own, 'public.account_merge_ticket()') #>> '{}';
  x := pg_temp.call(acc2, format('public.account_merge(%L)', tk));
  r := r || jsonb_build_object('room with one''s own guest refused after the merge', x->>'err' is null and pg_temp.call(acc2, day)->>'err' = '22023');

  select count(*) into n from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner);
  r := r || jsonb_build_object('all wallets equal their ledgers', n = 0);
  select count(*) into n from jsonb_array_elements(r) e, jsonb_each(e) k where k.value = 'true'::jsonb;
  -- Always ends here: nothing above is ever committed.
  raise exception 'ROLLED BACK ON PURPOSE: % of % passed %', n, jsonb_array_length(r), r;
end
$do$;
