-- Undo supabase/migrations/20261221000000_account_sync.sql (by hand, only if needed). Synced rows
-- are dropped with their table; what is on the phones stays. private.delete_data goes back to its
-- accounts form.

drop function public.sync_push(jsonb);
drop function public.sync_pull(bigint);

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
end;
$$;

drop table private.account_data;
drop sequence private.account_data_rev;
