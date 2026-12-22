-- Dice Coins (Phase 5.5, docs/PHASE5_ECONOMY.md): a wallet per user, an append-only ledger, and the
-- coins a verified game pays. Nothing here trusts the phone: coins are posted by the server for a
-- source it can name once (a session, a game day), and the phone can only read its wallet.
--
-- Values are in private.coin_rules. A value left null is a decision still open, and that part pays
-- nothing (session-length games, E5) or has no limit (a daily cap on game coins, E7).

/* ---------- Rules ---------- */

create table private.coin_rules (
  id boolean primary key default true check (id),
  -- Base coins for a verified game, by the game's length class (private.games.length).
  short_game int check (short_game >= 0),
  medium_game int check (medium_game >= 0),
  long_game int check (long_game >= 0),
  session_game int check (session_game >= 0),
  -- Extra coins for the first verified game of a game day (10:00 UTC to 10:00 UTC).
  first_game_of_day int check (first_game_of_day >= 0),
  -- Most game coins (base coins, not the day bonus) one user earns on one game day. Null: no cap.
  daily_game_cap int check (daily_game_cap >= 0)
);
-- The approved amounts: 5, 10 and 15 coins, and 5 for the first game of the day.
insert into private.coin_rules (short_game, medium_game, long_game, session_game, first_game_of_day, daily_game_cap)
values (5, 10, 15, null, 5, null);

/* ---------- Wallet and ledger ---------- */

create table private.coin_wallets (
  owner uuid primary key,
  balance int not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

-- Every change to a wallet, never updated or deleted except by a merge (owner) or by deleting the
-- user's data. The wallet's balance is the sum of its owner's rows.
create table private.coin_ledger (
  id bigint generated always as identity primary key,
  owner uuid not null,
  -- What paid or took the coins, once per owner: play:<session>, day:<game day>.
  source text not null check (source ~ '^[a-z]+:[A-Za-z0-9:._-]{1,200}$'),
  kind text not null check (kind in ('game', 'day')),
  amount int not null check (amount <> 0),
  game_day date,
  at timestamptz not null default now(),
  unique (owner, source)
);
create index coin_ledger_owner on private.coin_ledger (owner, id desc);
create index coin_ledger_day on private.coin_ledger (owner, game_day) where game_day is not null;

-- Posts one change to a wallet, once per (owner, source). Returns the new balance, or null when the
-- source was posted before (a retry). Spending more than the balance raises P0004. The wallet row is
-- locked for the change, so two calls for one owner run one after the other.
create function private.coin_post(p_owner uuid, p_source text, p_kind text, p_amount int, p_game_day date default null)
returns int
language plpgsql
set search_path = ''
as $$
declare
  bal int;
begin
  if p_owner is null or coalesce(p_amount, 0) = 0 then return null; end if;
  insert into private.coin_wallets (owner) values (p_owner) on conflict do nothing;
  select balance into bal from private.coin_wallets where owner = p_owner for update;
  if exists (select 1 from private.coin_ledger where owner = p_owner and source = p_source) then return null; end if;
  if bal + p_amount < 0 then raise exception 'not enough coins' using errcode = 'P0004'; end if;
  insert into private.coin_ledger (owner, source, kind, amount, game_day) values (p_owner, p_source, p_kind, p_amount, p_game_day);
  update private.coin_wallets set balance = bal + p_amount, updated_at = now() where owner = p_owner;
  return bal + p_amount;
end;
$$;

/* ---------- Coins for verified games ---------- */

-- A row in private.plays is a verified game (session_finish: completed, at least the game's minimum
-- length, once per seat). It pays the game's base coins and, the first time on a game day, the day
-- bonus. Merges move plays with an update, which pays nothing again.
create function private.coins_for_play()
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

create trigger coins_for_play after insert on private.plays for each row execute function private.coins_for_play();

/* ---------- Reading ---------- */

-- The caller's balance, the latest changes (30 a page, older than p_before when given) and what a
-- game pays. Each change says what it was for: the game for game coins.
create function public.coins_mine(p_before bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r private.coin_rules;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into r from private.coin_rules;
  return jsonb_build_object(
    'balance', coalesce((select balance from private.coin_wallets where owner = me), 0),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'kind', h.kind, 'amount', h.amount, 'at', h.at, 'game', h.game) order by h.id desc)
      from (
        select l.id, l.kind, l.amount, l.at, p.game
        from private.coin_ledger l
        left join private.plays p on l.kind = 'game' and p.owner = me and l.source = 'play:' || p.session::text
        where l.owner = me and (p_before is null or l.id < p_before)
        order by l.id desc
        limit 30
      ) h
    ), '[]'::jsonb),
    'rules', jsonb_build_object('short', r.short_game, 'medium', r.medium_game, 'long', r.long_game, 'session', r.session_game,
      'first_of_day', r.first_game_of_day, 'daily_cap', r.daily_game_cap)
  );
end;
$$;

/* ---------- Merging and deleting ---------- */

-- A guest's coins join the account (from account_merge, which already holds both users' XP locks).
-- Every row the guest earned is kept: one with a source the account also has (the same room game,
-- the same game day) is kept under merged:<guest>:<source>, so the coins the guest may have spent
-- are still covered and the balance stays the sum of the rows.
create function private.merge_economy(p_guest uuid, p_account uuid)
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

create function private.delete_economy(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from private.coin_ledger where owner = p_user;
  delete from private.coin_wallets where owner = p_user;
end;
$$;

-- account_merge as in 20261218000000_accounts.sql, plus the economy.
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

  -- Dice Coins (private.merge_economy, from 20261224000000).
  moved := moved || private.merge_economy(g, me);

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

-- delete_data as in 20261221000000_account_sync.sql, plus the economy.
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
  perform private.delete_economy(p_user);
end;
$$;

/* ---------- Grants ---------- */

revoke all on table private.coin_rules, private.coin_wallets, private.coin_ledger from public, anon, authenticated;
revoke all on function private.coin_post(uuid, text, text, int, date), private.coins_for_play(), private.merge_economy(uuid, uuid),
  private.delete_economy(uuid) from public, anon, authenticated;
revoke all on function public.coins_mine(bigint) from public, anon;
grant execute on function public.coins_mine(bigint) to authenticated;
-- account_merge and delete_data keep their grants (create or replace).
