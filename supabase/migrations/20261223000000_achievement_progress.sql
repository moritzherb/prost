-- Achievement progress that matches the unlock rules (Phase 5.2, docs/PHASE5_ECONOMY.md).
--   * "Completionist" (tried-all) unlocks with a full-length verified game of every game that has
--     been in the app for 30 days, but its bar counted distinct games of any length against every
--     game on the phone. achievements_mine now also returns full_tried (those games played at full
--     length) and full_needed (how many such games there are), so the bar shows the real rule.
-- Nothing else changes; the unlock rules stay in private.evaluate_achievements.
-- Rollback: supabase/rollbacks/20261223000000_achievement_progress_down.sql.

create or replace function public.achievements_mine()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  result := private.evaluate_achievements(me);
  return jsonb_set(result, '{stats}', (result -> 'stats') || jsonb_build_object(
    'full_needed', (select count(*) from private.games g where g.added_at <= now() - interval '30 days'),
    'full_tried', (select count(*) from private.games g where g.added_at <= now() - interval '30 days'
      and exists (select 1 from private.plays p where p.owner = me and p.game = g.id and p.full_length))
  ));
end;
$$;
-- create or replace keeps the grants (authenticated only).
