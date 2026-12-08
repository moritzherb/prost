-- Undo supabase/migrations/20261208000000_social.sql (by hand, only if needed): every friend,
-- group and activity row is lost. delete_my_data goes back to the Premium migration's version.
drop function if exists public.social_join;
drop function if exists public.social_privacy;
drop function if exists public.social_publish;
drop function if exists public.social_me;
drop function if exists public.friend_add;
drop function if exists public.friend_answer;
drop function if exists public.friend_remove;
drop function if exists public.friend_block;
drop function if exists public.friend_unblock;
drop function if exists public.social_friends;
drop function if exists public.group_create;
drop function if exists public.group_join;
drop function if exists public.group_leave;
drop function if exists public.group_delete;
drop function if exists public.social_groups_mine;
drop function if exists public.activity_post;
drop function if exists public.social_feed;
drop function if exists public.friends_board;
drop function if exists public.group_board;
drop function if exists private.me;
drop function if exists private.by_handle;
drop function if exists private.are_friends;
drop table if exists public.social_activity;
drop table if exists public.group_members;
drop table if exists public.social_groups;
drop table if exists private.friend_request_log;
drop table if exists public.blocks;
drop table if exists public.friendships;
drop table if exists public.friend_requests;
drop table if exists public.social_profiles;

create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then return; end if;
  delete from public.backups where owner = me;
  delete from public.boards where owner = me;
  delete from public.shared_content where owner = me;
  delete from public.content_reports where reporter = me;
end;
$$;
