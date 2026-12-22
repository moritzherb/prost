-- Phase 4 decision D1 (2026-12-16): friendships belong to accounts. A guest (anonymous sign-in)
-- can't send or accept a friend request or post a story, and a guest's friend code finds nobody.
-- Declining a request, removing and blocking stay open to everyone. The local crew is untouched.
-- Each function is replaced in place, which keeps its grants.

create or replace function public.friend_add(p_handle text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  them uuid;
begin
  if not private.is_permanent(me) then raise exception 'account needed' using errcode = 'P0003'; end if;
  perform private.lookup(me);
  them := private.by_handle(me, p_handle);
  -- A guest's code finds nobody: friendships are between accounts only.
  if them is null or not private.is_permanent(them) then return 'not-found'; end if;
  if private.are_friends(me, them) then return 'friends'; end if;
  if exists (select 1 from public.friend_requests where from_user = them and to_user = me) then
    if (select count(*) from public.friendships where a = me or b = me) >= 200
       or (select count(*) from public.friendships where a = them or b = them) >= 200 then
      raise exception 'too many friends' using errcode = '54000';
    end if;
    delete from public.friend_requests where (from_user = them and to_user = me) or (from_user = me and to_user = them);
    insert into public.friendships (a, b) values (least(me, them), greatest(me, them)) on conflict do nothing;
    return 'friends';
  end if;
  if exists (select 1 from public.friend_requests where from_user = me and to_user = them) then return 'requested'; end if;
  -- Against spam: 30 requests a day, 50 waiting at once.
  delete from private.friend_request_log where at < now() - interval '1 day';
  if (select count(*) from private.friend_request_log where user_id = me) >= 30
     or (select count(*) from public.friend_requests where from_user = me) >= 50 then
    raise exception 'too many requests' using errcode = '54000';
  end if;
  insert into private.friend_request_log (user_id) values (me);
  insert into public.friend_requests (from_user, to_user) values (me, them) on conflict do nothing;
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
  if p_accept and not private.is_permanent(me) then raise exception 'account needed' using errcode = 'P0003'; end if;
  if them is null or not exists (select 1 from public.friend_requests where from_user = them and to_user = me) then return; end if;
  if p_accept and (
    (select count(*) from public.friendships where a = me or b = me) >= 200
    or (select count(*) from public.friendships where a = them or b = them) >= 200
  ) then
    raise exception 'too many friends' using errcode = '54000';
  end if;
  delete from public.friend_requests where from_user = them and to_user = me;
  if p_accept then
    insert into public.friendships (a, b) values (least(me, them), greatest(me, them)) on conflict do nothing;
  end if;
end;
$$;

create or replace function public.story_post(p_body text, p_game text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  body text := trim(coalesce(p_body, ''));
  new_id uuid;
begin
  if not private.is_permanent(me) then raise exception 'account needed' using errcode = 'P0003'; end if;
  if char_length(body) not between 1 and 120 then raise exception 'bad story' using errcode = '22023'; end if;
  if p_game is not null and p_game !~ '^[a-z0-9-]{1,40}$' then raise exception 'bad game' using errcode = '22023'; end if;
  perform private.story_cleanup();
  if (select count(*) from private.stories where author = me) >= 10 then
    raise exception 'too many stories' using errcode = '54000';
  end if;
  insert into private.stories (author, body, game) values (me, body, p_game) returning stories.id into new_id;
  return new_id;
end;
$$;
