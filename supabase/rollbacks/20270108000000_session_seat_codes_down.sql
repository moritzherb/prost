-- Rollback of supabase/migrations/20270108000000_session_seat_codes.sql. Run by hand, never on a live
-- database without a backup. Winners already stored are accounts and stay. Apps that ask for a code
-- get none and then name no winner; everything else in a room counts as before.
-- One transaction: any error, and nothing has changed.

begin;
-- Give up rather than keep players' reports waiting; nothing has changed then, run it again.
set local lock_timeout = '2s';

drop trigger session_seat_winner on private.session_seats;
drop function private.seat_winner();
drop function public.session_seat(uuid);
alter table private.session_seats drop column code;
commit;
