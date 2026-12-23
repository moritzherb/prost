-- Undo 20261223000000_achievement_progress.sql: achievements_mine as in 20261210000000_verified_sessions.sql.
create or replace function public.achievements_mine()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  return private.evaluate_achievements(me);
end;
$$;
