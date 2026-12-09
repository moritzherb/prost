-- Undo supabase/migrations/20261209000000_hub_hardening.sql (by hand, only if needed): the
-- functions go back to their 20261208 versions (with the problems that migration fixed).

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

create or replace function public.xp_game(p_event text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.seasons;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into s from public.seasons where now() >= starts_at and now() < ends_at order by starts_at desc limit 1;
  if not found then return null; end if;
  if (select count(*) from public.xp_events where owner = me and created_at > now() - interval '1 day') >= 60 then
    raise exception 'too many' using errcode = '54000';
  end if;
  insert into public.xp_events (owner, season, event, xp) values (me, s.id, p_event, s.xp_per_game)
  on conflict do nothing;
  return (select coalesce(sum(xp), 0) from public.xp_events where owner = me and season = s.id);
end;
$$;

create or replace function public.sync_backup(p_data jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  update public.backups set data = p_data, updated_at = now() where owner = me;
  return found;
end;
$$;

drop function if exists private.lookup(uuid);
drop table if exists private.code_lookups;
