-- Undo supabase/migrations/20261208000200_progress.sql (by hand, only if needed): all seasons,
-- XP and claims are lost. delete_my_data goes back to the social migration's version.
drop function if exists public.season_current();
drop function if exists public.xp_game(text);
drop function if exists public.season_claim(text, int, text);
drop function if exists public.season_rewards();
drop table if exists public.season_claims;
drop table if exists public.xp_events;
drop table if exists public.seasons;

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
