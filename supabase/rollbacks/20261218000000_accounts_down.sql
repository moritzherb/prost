-- Undo supabase/migrations/20261218000000_accounts.sql (by hand, only if needed). Usernames and
-- open merge tickets are dropped with their tables. Data already moved by a merge stays with the
-- account it moved to. delete_my_data goes back to its verified-sessions form.

drop function public.account_delete(uuid, text);
drop function public.account_merge(text);
drop function public.account_merge_ticket();
drop function public.account_me();
drop function public.account_set_username(text);
drop function public.account_username_available(text);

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
  for g in select group_id from public.group_members where user_id = me loop
    perform public.group_leave(g);
  end loop;
  delete from private.friend_request_log where user_id = me;
  delete from public.social_profiles where user_id = me;
  delete from private.xp_ledger where owner = me;
  delete from private.achievement_unlocks where owner = me;
  delete from private.plays where owner = me;
  delete from private.wins where winner = me;
  delete from private.session_seats where account = me;
  -- Rooms this user hosted stay (with its id as host only): the others' verified games are theirs.
  delete from private.game_sessions where host = me and not room;
  delete from public.season_claims where owner = me;
end;
$$;

drop function private.delete_data(uuid);
drop function private.ticket_hash(text);
drop function private.username_wait();
drop function private.username_reserved(text);
drop function private.is_permanent(uuid);
drop table private.merge_tickets, public.account_profiles;
