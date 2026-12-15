-- Undo supabase/migrations/20261219000000_social_accounts.sql (by hand, only if needed). The online
-- columns and their values are dropped. social_me and social_friends go back to their original form.

drop function public.profile_stats(text);
drop function private.verified_stats(uuid);
drop function public.friend_add_username(text);
drop function public.social_online(boolean);
drop function public.social_heartbeat();

drop function public.social_me();
create function public.social_me()
returns table (handle text, name text, color text, show_activity boolean, show_stats boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle, p.name, p.color, p.show_activity, p.show_stats from public.social_profiles p where p.user_id = auth.uid();
$$;

drop function public.social_friends();
create function public.social_friends()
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

drop function private.online_window();
alter table public.social_profiles drop column show_online, drop column last_seen;

revoke all on function public.social_me(), public.social_friends() from public, anon;
grant execute on function public.social_me(), public.social_friends() to authenticated;
