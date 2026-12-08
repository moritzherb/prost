-- prost! Hub, social (spec §7–§8, §12): profiles with a friend code, friend requests, friends,
-- blocks, groups, an activity feed and friends' leaderboards.
--   * Every table is closed (row level security on, no grants): phones only call the functions
--     below, which act as the signed-in user (auth.uid()) and check everything they're given.
--   * A friend code is 8 letters drawn at random, never the internal user id.
--   * Nobody finds anyone without their code; a blocked user sees the blocker as not there.
--   * Activity carries no free text: a kind, a game and a number (the app writes the words).
--   * Adding friends, groups and the feed are free. The leaderboards are Premium, checked here.

/* ---------- Profiles ---------- */

create table public.social_profiles (
  user_id uuid primary key default auth.uid(),
  handle text not null unique check (handle ~ '^[A-HJKMNP-Z2-9]{8}$'),
  name text not null check (char_length(name) between 1 and 18),
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  show_activity boolean not null default true,
  show_stats boolean not null default true,
  -- Games finished, by game id: what the leaderboards compare (never anything about drinking).
  played jsonb not null default '{}' check (jsonb_typeof(played) = 'object' and pg_column_size(played) < 4096),
  updated_at timestamptz not null default now()
);
alter table public.social_profiles enable row level security;
revoke all on table public.social_profiles from anon, authenticated;

/* ---------- Friends ---------- */

create table public.friend_requests (
  from_user uuid not null references public.social_profiles (user_id) on delete cascade,
  to_user uuid not null references public.social_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_user, to_user),
  check (from_user <> to_user)
);
create index friend_requests_to on public.friend_requests (to_user);

-- One row per pair, the smaller id first.
create table public.friendships (
  a uuid not null references public.social_profiles (user_id) on delete cascade,
  b uuid not null references public.social_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
create index friendships_b on public.friendships (b);

create table public.blocks (
  blocker uuid not null references public.social_profiles (user_id) on delete cascade,
  blocked uuid not null references public.social_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

-- Every friend request sent, for the daily limit (kept a day, see friend_add).
create table private.friend_request_log (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index friend_request_log_user on private.friend_request_log (user_id, at);

/* ---------- Groups ---------- */

create table public.social_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  owner uuid not null references public.social_profiles (user_id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJKMNP-Z2-9]{6}$'),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.social_groups (id) on delete cascade,
  user_id uuid not null references public.social_profiles (user_id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user on public.group_members (user_id);

/* ---------- Activity ---------- */

create table public.social_activity (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.social_profiles (user_id) on delete cascade,
  kind text not null check (kind in ('result', 'record', 'challenge', 'game-night', 'design')),
  game text check (game ~ '^[a-z0-9-]{1,32}$'),
  value int check (value between 0 and 1000000),
  created_at timestamptz not null default now()
);
create index social_activity_user on public.social_activity (user_id, created_at desc);

alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.social_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.social_activity enable row level security;
revoke all on table public.friend_requests, public.friendships, public.blocks, public.social_groups, public.group_members, public.social_activity from anon, authenticated;

/* ---------- Helpers (not callable by phones) ---------- */

create or replace function private.me()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not exists (select 1 from public.social_profiles where user_id = me) then raise exception 'no profile' using errcode = 'P0002'; end if;
  return me;
end;
$$;

-- The user behind a friend code, unless either has blocked the other (then: nobody).
create or replace function private.by_handle(p_me uuid, p_handle text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select p.user_id from public.social_profiles p
  where p.handle = upper(trim(p_handle))
    and p.user_id <> p_me
    and not exists (select 1 from public.blocks b where (b.blocker = p.user_id and b.blocked = p_me) or (b.blocker = p_me and b.blocked = p.user_id));
$$;

create or replace function private.are_friends(p_x uuid, p_y uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.friendships f where f.a = least(p_x, p_y) and f.b = greatest(p_x, p_y));
$$;

revoke all on function private.me(), private.by_handle(uuid, text), private.are_friends(uuid, uuid) from public, anon, authenticated;

/* ---------- Profile ---------- */

-- Join the social part (or update the name and colour): returns this user's friend code.
create or replace function public.social_join(p_name text, p_color text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  h text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select handle into h from public.social_profiles where user_id = me;
  if h is not null then
    update public.social_profiles set name = left(coalesce(nullif(trim(p_name), ''), 'Player'), 18), color = lower(p_color), updated_at = now() where user_id = me;
    return h;
  end if;
  loop
    h := public.random_code(8);
    begin
      insert into public.social_profiles (user_id, handle, name, color) values (me, h, left(coalesce(nullif(trim(p_name), ''), 'Player'), 18), lower(p_color));
      return h;
    exception when unique_violation then
      -- That code is taken: draw another.
    end;
  end loop;
end;
$$;

create or replace function public.social_privacy(p_activity boolean, p_stats boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.social_profiles set show_activity = coalesce(p_activity, show_activity), show_stats = coalesce(p_stats, show_stats), updated_at = now() where user_id = private.me();
end;
$$;

-- This phone's games finished, by game id (counts only).
create or replace function public.social_publish(p_played jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  bad int;
begin
  if coalesce(jsonb_typeof(p_played), '') <> 'object' then raise exception 'bad stats' using errcode = '22023'; end if;
  select count(*) into bad from jsonb_each(p_played) e
  where e.key !~ '^[a-z0-9-]{1,32}$' or jsonb_typeof(e.value) <> 'number' or (e.value)::numeric not between 0 and 1000000 or (e.value)::numeric <> floor((e.value)::numeric);
  if bad > 0 or (select count(*) from jsonb_object_keys(p_played)) > 64 then raise exception 'bad stats' using errcode = '22023'; end if;
  update public.social_profiles set played = p_played, updated_at = now() where user_id = me;
end;
$$;

-- This user's own profile (null before joining).
create or replace function public.social_me()
returns table (handle text, name text, color text, show_activity boolean, show_stats boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle, p.name, p.color, p.show_activity, p.show_stats from public.social_profiles p where p.user_id = auth.uid();
$$;

/* ---------- Friends ---------- */

-- Ask someone (by their code) to be friends; if they had asked already, you're friends now.
-- 'requested' | 'friends' | 'not-found' (also for a blocked pair, so blocking can't be detected).
create or replace function public.friend_add(p_handle text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  them uuid := private.by_handle(me, p_handle);
begin
  if them is null then return 'not-found'; end if;
  if private.are_friends(me, them) then return 'friends'; end if;
  if exists (select 1 from public.friend_requests where from_user = them and to_user = me) then
    delete from public.friend_requests where (from_user = them and to_user = me) or (from_user = me and to_user = them);
    if (select count(*) from public.friendships where a = me or b = me) >= 200 then raise exception 'too many friends' using errcode = '54000'; end if;
    insert into public.friendships (a, b) values (least(me, them), greatest(me, them)) on conflict do nothing;
    return 'friends';
  end if;
  if exists (select 1 from public.friend_requests where from_user = me and to_user = them) then return 'requested'; end if;
  -- Against spam and guessing codes: 30 requests a day, 50 waiting at once.
  delete from private.friend_request_log where at < now() - interval '1 day';
  if (select count(*) from private.friend_request_log where user_id = me) >= 30
     or (select count(*) from public.friend_requests where from_user = me) >= 50 then
    raise exception 'too many requests' using errcode = '54000';
  end if;
  insert into private.friend_request_log (user_id) values (me);
  insert into public.friend_requests (from_user, to_user) values (me, them);
  return 'requested';
end;
$$;

create or replace function public.friend_answer(p_handle text, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  them uuid := private.by_handle(me, p_handle);
begin
  if them is null or not exists (select 1 from public.friend_requests where from_user = them and to_user = me) then return; end if;
  delete from public.friend_requests where from_user = them and to_user = me;
  if p_accept then
    if (select count(*) from public.friendships where a = me or b = me) >= 200 then raise exception 'too many friends' using errcode = '54000'; end if;
    insert into public.friendships (a, b) values (least(me, them), greatest(me, them)) on conflict do nothing;
  end if;
end;
$$;

-- Unfriend, or take back a request (theirs or yours).
create or replace function public.friend_remove(p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  them uuid;
begin
  select user_id into them from public.social_profiles where handle = upper(trim(p_handle));
  if them is null then return; end if;
  delete from public.friendships where a = least(me, them) and b = greatest(me, them);
  delete from public.friend_requests where (from_user = me and to_user = them) or (from_user = them and to_user = me);
end;
$$;

create or replace function public.friend_block(p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  them uuid;
begin
  select user_id into them from public.social_profiles where handle = upper(trim(p_handle)) and user_id <> me;
  if them is null then return; end if;
  perform public.friend_remove(p_handle);
  insert into public.blocks (blocker, blocked) values (me, them) on conflict do nothing;
end;
$$;

create or replace function public.friend_unblock(p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.blocks b using public.social_profiles p
  where b.blocker = private.me() and b.blocked = p.user_id and p.handle = upper(trim(p_handle));
end;
$$;

-- Friends, requests both ways, and who you blocked: what the Friends screen lists.
create or replace function public.social_friends()
returns table (handle text, name text, color text, state text)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.me() as id)
  select p.handle, p.name, p.color, 'friend' from public.friendships f, me, public.social_profiles p
    where (f.a = me.id or f.b = me.id) and p.user_id = case when f.a = me.id then f.b else f.a end
  union all
  select p.handle, p.name, p.color, 'incoming' from public.friend_requests r, me, public.social_profiles p
    where r.to_user = me.id and p.user_id = r.from_user
  union all
  select p.handle, p.name, p.color, 'outgoing' from public.friend_requests r, me, public.social_profiles p
    where r.from_user = me.id and p.user_id = r.to_user
  union all
  select p.handle, p.name, p.color, 'blocked' from public.blocks b, me, public.social_profiles p
    where b.blocker = me.id and p.user_id = b.blocked;
$$;

/* ---------- Groups ---------- */

create or replace function public.group_create(p_name text)
returns table (id uuid, code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  g uuid;
  c text;
begin
  if (select count(*) from public.social_groups where owner = me) >= 20 then raise exception 'too many groups' using errcode = '54000'; end if;
  loop
    c := public.random_code(6);
    begin
      insert into public.social_groups (name, owner, code) values (left(coalesce(nullif(trim(p_name), ''), 'Group'), 30), me, c) returning social_groups.id into g;
      exit;
    exception when unique_violation then
    end;
  end loop;
  insert into public.group_members (group_id, user_id) values (g, me);
  return query select g, c;
end;
$$;

-- Join with a group's code: 'joined' | 'not-found' | 'full'.
create or replace function public.group_join(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  g uuid;
begin
  select s.id into g from public.social_groups s where s.code = upper(trim(p_code));
  if g is null then return 'not-found'; end if;
  if exists (select 1 from public.group_members where group_id = g and user_id = me) then return 'joined'; end if;
  if (select count(*) from public.group_members where group_id = g) >= 30 then return 'full'; end if;
  if (select count(*) from public.group_members where user_id = me) >= 30 then raise exception 'too many groups' using errcode = '54000'; end if;
  insert into public.group_members (group_id, user_id) values (g, me);
  return 'joined';
end;
$$;

-- Leave a group; the owner leaving gives it to the longest member, the last one leaving ends it.
create or replace function public.group_leave(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  heir uuid;
begin
  delete from public.group_members where group_id = p_id and user_id = me;
  if not found then return; end if;
  if exists (select 1 from public.social_groups where id = p_id and owner = me) then
    select user_id into heir from public.group_members where group_id = p_id order by joined_at limit 1;
    if heir is null then delete from public.social_groups where id = p_id;
    else update public.social_groups set owner = heir where id = p_id;
    end if;
  end if;
end;
$$;

-- Only the owner may delete a group.
create or replace function public.group_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.social_groups where id = p_id and owner = private.me();
end;
$$;

-- The groups this user is in, with their members (the code only for members, to invite more).
create or replace function public.social_groups_mine()
returns table (id uuid, name text, code text, mine boolean, members jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.me() as id)
  select g.id, g.name, g.code, g.owner = me.id,
    (select jsonb_agg(jsonb_build_object('handle', p.handle, 'name', p.name, 'color', p.color) order by m2.joined_at)
       from public.group_members m2 join public.social_profiles p on p.user_id = m2.user_id where m2.group_id = g.id)
  from public.social_groups g join public.group_members m on m.group_id = g.id, me
  where m.user_id = me.id
  order by g.created_at;
$$;

/* ---------- Activity ---------- */

-- Something that happened on this phone (a game finished, a record, a game night): 30 a day.
create or replace function public.activity_post(p_kind text, p_game text, p_value int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
begin
  if not (select show_activity from public.social_profiles where user_id = me) then return; end if;
  if (select count(*) from public.social_activity where user_id = me and created_at > now() - interval '1 day') >= 30 then return; end if;
  insert into public.social_activity (user_id, kind, game, value) values (me, p_kind, p_game, p_value);
  delete from public.social_activity where user_id = me and created_at < now() - interval '30 days';
end;
$$;

-- The last two weeks from friends and group mates who share their activity (yours too), newest first.
create or replace function public.social_feed()
returns table (handle text, name text, color text, kind text, game text, value int, created_at timestamptz, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.me() as id),
  people as (
    select me.id as user_id from me
    union select case when f.a = me.id then f.b else f.a end from public.friendships f, me where f.a = me.id or f.b = me.id
    union select m2.user_id from public.group_members m join public.group_members m2 on m2.group_id = m.group_id, me where m.user_id = me.id
  )
  select p.handle, p.name, p.color, a.kind, a.game, a.value, a.created_at, a.user_id = me.id
  from public.social_activity a join people x on x.user_id = a.user_id join public.social_profiles p on p.user_id = a.user_id, me
  where a.created_at > now() - interval '14 days'
    and (p.show_activity or a.user_id = me.id)
    and not exists (select 1 from public.blocks b where (b.blocker = me.id and b.blocked = a.user_id) or (b.blocker = a.user_id and b.blocked = me.id))
  order by a.created_at desc
  limit 50;
$$;

/* ---------- Leaderboards (Premium) ---------- */

-- You and your friends who share their stats: games finished, by game.
create or replace function public.friends_board()
returns table (handle text, name text, color text, mine boolean, played jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
begin
  if not private.has_entitlement(me, 'premium') then raise exception 'premium only' using errcode = '42501'; end if;
  return query
    select p.handle, p.name, p.color, p.user_id = me, p.played from public.social_profiles p
    where p.user_id = me or (p.show_stats and private.are_friends(me, p.user_id));
end;
$$;

-- A group's members who share their stats (members only, Premium).
create or replace function public.group_board(p_id uuid)
returns table (handle text, name text, color text, mine boolean, played jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
begin
  if not private.has_entitlement(me, 'premium') then raise exception 'premium only' using errcode = '42501'; end if;
  if not exists (select 1 from public.group_members where group_id = p_id and user_id = me) then return; end if;
  return query
    select p.handle, p.name, p.color, p.user_id = me, p.played
    from public.group_members m join public.social_profiles p on p.user_id = m.user_id
    where m.group_id = p_id and (p.show_stats or p.user_id = me);
end;
$$;

/* ---------- Delete my data, now with the social part ---------- */

create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  g uuid;
begin
  if me is null then return; end if;
  delete from public.backups where owner = me;
  delete from public.boards where owner = me;
  delete from public.shared_content where owner = me;
  delete from public.content_reports where reporter = me;
  -- Groups this user owns pass on (or end), as when leaving them.
  for g in select group_id from public.group_members where user_id = me loop
    perform public.group_leave(g);
  end loop;
  delete from private.friend_request_log where user_id = me;
  -- Requests, friendships, blocks, memberships and activity go with the profile (on delete cascade).
  delete from public.social_profiles where user_id = me;
end;
$$;

/* ---------- Who may call what ---------- */

revoke all on function
  public.social_join(text, text), public.social_privacy(boolean, boolean), public.social_publish(jsonb), public.social_me(),
  public.friend_add(text), public.friend_answer(text, boolean), public.friend_remove(text), public.friend_block(text), public.friend_unblock(text), public.social_friends(),
  public.group_create(text), public.group_join(text), public.group_leave(uuid), public.group_delete(uuid), public.social_groups_mine(),
  public.activity_post(text, text, int), public.social_feed(), public.friends_board(), public.group_board(uuid)
from public, anon;
grant execute on function
  public.social_join(text, text), public.social_privacy(boolean, boolean), public.social_publish(jsonb), public.social_me(),
  public.friend_add(text), public.friend_answer(text, boolean), public.friend_remove(text), public.friend_block(text), public.friend_unblock(text), public.social_friends(),
  public.group_create(text), public.group_join(text), public.group_leave(uuid), public.group_delete(uuid), public.social_groups_mine(),
  public.activity_post(text, text, int), public.social_feed(), public.friends_board(), public.group_board(uuid)
to authenticated;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
