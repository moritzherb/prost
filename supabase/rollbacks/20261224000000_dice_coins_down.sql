-- Undo 20261224000000_dice_coins.sql. Coins and their history are dropped.

-- account_merge as in 20261218000000_accounts.sql.
create or replace function public.account_merge(p_ticket text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  g uuid;
  n int;
  moved jsonb := '{}';
  mine_profile boolean;
  guest_handle text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.is_permanent(me) then raise exception 'needs an account' using errcode = 'P0003'; end if;
  delete from private.merge_tickets t
    where t.hash = private.ticket_hash(coalesce(p_ticket, '')) and t.expires_at > now()
    returning t.guest into g;
  if g is null then raise exception 'unknown or expired ticket' using errcode = 'P0002'; end if;
  if g = me then return moved; end if;
  -- Only a guest's data moves: an account is never emptied into another one.
  if private.is_permanent(g) then raise exception 'not a guest' using errcode = '22023'; end if;

  -- Both sides' XP and lookups are serialized, in a fixed order so two merges can't deadlock.
  if g < me then perform private.lock_xp(g); perform private.lock_xp(me);
  else perform private.lock_xp(me); perform private.lock_xp(g); end if;

  -- Verified games. A session both were seated in stays one game for the account.
  update private.game_sessions set host = me where host = g;
  delete from private.session_seats s where s.account = g and exists (select 1 from private.session_seats a where a.session = s.session and a.account = me);
  update private.session_seats set account = me where account = g;
  update private.session_seats set winner = me where winner = g;
  delete from private.plays p where p.owner = g and exists (select 1 from private.plays a where a.owner = me and a.session = p.session);
  update private.plays set owner = me where owner = g;
  get diagnostics n = row_count; moved := moved || jsonb_build_object('plays', n);
  update private.wins set winner = me where winner = g;
  get diagnostics n = row_count; moved := moved || jsonb_build_object('wins', n);

  -- XP: one grant per source (a game, a win, an achievement) for the account. Caps apply at read,
  -- so two phones' days together still earn at most a day's cap.
  delete from private.xp_ledger x where x.owner = g and exists (select 1 from private.xp_ledger a where a.owner = me and a.source = x.source);
  update private.xp_ledger set owner = me where owner = g;
  get diagnostics n = row_count; moved := moved || jsonb_build_object('xp', n);

  -- Achievements and season rewards: the union, each once, at the earlier time.
  update private.achievement_unlocks a set unlocked_at = least(a.unlocked_at, x.unlocked_at)
    from private.achievement_unlocks x where a.owner = me and x.owner = g and x.achievement = a.achievement;
  delete from private.achievement_unlocks x where x.owner = g and exists (select 1 from private.achievement_unlocks a where a.owner = me and a.achievement = x.achievement);
  update private.achievement_unlocks set owner = me where owner = g;
  get diagnostics n = row_count; moved := moved || jsonb_build_object('achievements', n);
  update public.season_claims a set created_at = least(a.created_at, x.created_at)
    from public.season_claims x where a.owner = me and x.owner = g and (x.season, x.level, x.track) = (a.season, a.level, a.track);
  delete from public.season_claims x where x.owner = g and exists (
    select 1 from public.season_claims a where a.owner = me and (a.season, a.level, a.track) = (x.season, x.level, x.track));
  update public.season_claims set owner = me where owner = g;
  get diagnostics n = row_count; moved := moved || jsonb_build_object('claims', n);

  -- Shared boards, presets and reports.
  update public.boards set owner = me where owner = g;
  update public.shared_content set owner = me where owner = g;
  update public.content_reports set reporter = me where reporter = g;
  -- A backup code keeps working: the guest's backup moves only if the account has none.
  if not exists (select 1 from public.backups where owner = me) then
    update public.backups set owner = me where owner = g;
  end if;
  -- Rate limits carry over, so a merge never resets them.
  update private.code_lookups set user_id = me where user_id = g;
  update private.friend_request_log set user_id = me where user_id = g;

  -- Social profile, friends, requests, blocks, groups and activity.
  if exists (select 1 from public.social_profiles where user_id = g) then
    mine_profile := exists (select 1 from public.social_profiles where user_id = me);
    if not mine_profile then
      -- The account takes over the guest's profile (and its friend code once the guest's is gone).
      select handle into guest_handle from public.social_profiles where user_id = g;
      -- Every column, so settings added by later migrations (the online switch) come along too.
      insert into public.social_profiles
        select (jsonb_populate_record(null::public.social_profiles, to_jsonb(p) || jsonb_build_object('user_id', me, 'handle', public.random_code(8)))).*
        from public.social_profiles p where p.user_id = g;
    end if;

    delete from public.friendships f where (f.a = g and f.b = me) or (f.a = me and f.b = g);
    delete from public.friendships f where (f.a = g or f.b = g) and exists (
      select 1 from public.friendships x
      where x.a = least(me, case when f.a = g then f.b else f.a end) and x.b = greatest(me, case when f.a = g then f.b else f.a end));
    update public.friendships f set
      a = least(me, case when f.a = g then f.b else f.a end),
      b = greatest(me, case when f.a = g then f.b else f.a end)
      where f.a = g or f.b = g;
    get diagnostics n = row_count; moved := moved || jsonb_build_object('friends', n);

    delete from public.friend_requests r where (r.from_user = g and r.to_user = me) or (r.from_user = me and r.to_user = g);
    delete from public.friend_requests r where r.from_user = g and exists (select 1 from public.friend_requests x where x.from_user = me and x.to_user = r.to_user);
    delete from public.friend_requests r where r.to_user = g and exists (select 1 from public.friend_requests x where x.to_user = me and x.from_user = r.from_user);
    update public.friend_requests set from_user = me where from_user = g;
    update public.friend_requests set to_user = me where to_user = g;
    -- A request between people who are now friends has nothing left to ask.
    delete from public.friend_requests r where (r.from_user = me or r.to_user = me) and exists (
      select 1 from public.friendships f where f.a = least(r.from_user, r.to_user) and f.b = greatest(r.from_user, r.to_user));

    delete from public.blocks b where (b.blocker = g and b.blocked = me) or (b.blocker = me and b.blocked = g);
    delete from public.blocks b where b.blocker = g and exists (select 1 from public.blocks x where x.blocker = me and x.blocked = b.blocked);
    delete from public.blocks b where b.blocked = g and exists (select 1 from public.blocks x where x.blocked = me and x.blocker = b.blocker);
    update public.blocks set blocker = me where blocker = g;
    update public.blocks set blocked = me where blocked = g;
    -- A block, from either side, wins over a friendship or request the other side brought along.
    delete from public.friendships f where (f.a = me or f.b = me) and exists (
      select 1 from public.blocks b where (b.blocker = f.a and b.blocked = f.b) or (b.blocker = f.b and b.blocked = f.a));
    delete from public.friend_requests r where (r.from_user = me or r.to_user = me) and exists (
      select 1 from public.blocks b where (b.blocker = r.from_user and b.blocked = r.to_user) or (b.blocker = r.to_user and b.blocked = r.from_user));

    delete from public.group_members m where m.user_id = g and exists (select 1 from public.group_members x where x.user_id = me and x.group_id = m.group_id);
    update public.group_members set user_id = me where user_id = g;
    update public.social_groups set owner = me where owner = g;
    update public.social_activity set user_id = me where user_id = g;

    delete from public.social_profiles where user_id = g;
    if not mine_profile then
      update public.social_profiles set handle = guest_handle where user_id = me;
    end if;
  end if;

  return moved;
end;
$$;

-- delete_data as in 20261221000000_account_sync.sql.
create or replace function private.delete_data(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  grp uuid;
  heir uuid;
begin
  if p_user is null then return; end if;
  delete from public.backups where owner = p_user;
  delete from public.boards where owner = p_user;
  delete from public.shared_content where owner = p_user;
  delete from public.content_reports where reporter = p_user;
  -- Leaving a group hands it to the longest member, or ends it (as public.group_leave does).
  for grp in select group_id from public.group_members where user_id = p_user loop
    delete from public.group_members where group_id = grp and user_id = p_user;
    if exists (select 1 from public.social_groups where id = grp and owner = p_user) then
      select user_id into heir from public.group_members where group_id = grp order by joined_at limit 1;
      if heir is null then delete from public.social_groups where id = grp;
      else update public.social_groups set owner = heir where id = grp;
      end if;
    end if;
  end loop;
  delete from public.social_groups where owner = p_user;
  delete from private.friend_request_log where user_id = p_user;
  -- Requests, friendships, blocks and activity go with the profile (on delete cascade).
  delete from public.social_profiles where user_id = p_user;
  delete from private.xp_ledger where owner = p_user;
  delete from private.achievement_unlocks where owner = p_user;
  delete from private.plays where owner = p_user;
  delete from private.wins where winner = p_user;
  delete from private.session_seats where account = p_user;
  -- Rooms this user hosted stay (with its id as host only): the others' verified games are theirs.
  delete from private.game_sessions where host = p_user and not room;
  delete from public.season_claims where owner = p_user;
  delete from public.account_profiles where user_id = p_user;
  delete from private.merge_tickets where guest = p_user;
  delete from private.code_lookups where user_id = p_user;
  delete from private.account_data where owner = p_user;
end;
$$;

drop trigger if exists coins_for_play on private.plays;
drop function if exists public.coins_mine(bigint);
drop function if exists private.merge_economy(uuid, uuid);
drop function if exists private.delete_economy(uuid);
drop function if exists private.coins_for_play();
drop function if exists private.coin_post(uuid, text, text, int, date);
drop table if exists private.coin_ledger;
drop table if exists private.coin_wallets;
drop table if exists private.coin_rules;
