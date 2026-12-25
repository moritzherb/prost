-- Rollback of supabase/migrations/20270114000000_who_am_i.sql. Run by hand, never on a live database without a
-- backup. Refuses by itself (foreign key) once somebody played the game: their session names it.
-- One transaction: any error, and nothing has changed.

begin;
-- Give up rather than keep players waiting; nothing has changed then, run it again.
set local lock_timeout = '2s';
delete from private.games where id = 'who-am-i';
commit;
