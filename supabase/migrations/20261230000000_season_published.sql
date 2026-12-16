-- Seasons stay unlaunched until published (docs/PHASE5_ECONOMY.md, "Corrections": E9).
--   * public.seasons gets published, false by default. An unpublished season earns no XP, is not
--     returned by season_current and cannot be claimed, whatever its dates say. The structure is
--     unchanged: 56 days, 40 levels, 9,480 XP, daily cap 1,000, weekly limit 1,800, weekly
--     achievement release 600, player-anchored weeks, 10:00 UTC reset, Free and Premium tracks.
--   * supabase/seeds/season-1.sql inserts Season 1 unpublished, with placeholder rewards. Launching
--     it is one statement, run only after the owner approves the rewards and dates:
--       update public.seasons set published = true where id = 's1';
--   * Seasons that exist when this runs become unpublished too (production has no seasons table yet).
-- Not applied anywhere. Rollback: supabase/rollbacks/20261230000000_season_published_down.sql
-- (refuses while an unpublished season exists, because dropping the flag would launch it).

alter table public.seasons add column published boolean not null default false;

-- As in 20261210000000_verified_sessions.sql, published seasons only.
create or replace function private.current_season()
returns text
language sql
stable
set search_path = ''
as $$
  select s.id from public.seasons s join private.season_rules r on r.season = s.id
  where s.published and now() >= s.starts_at and now() < s.ends_at
  order by s.starts_at desc limit 1
$$;

-- As in 20261210000000_verified_sessions.sql: an unpublished season has no levels to claim.
create or replace function public.season_claim(p_season text, p_level int, p_track text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.seasons;
  lv jsonb;
  have int;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into s from public.seasons where id = p_season;
  if not found or not s.published or p_track not in ('free', 'premium') or p_level < 0 or p_level >= jsonb_array_length(s.levels)
     or not exists (select 1 from private.season_rules where season = s.id) then
    raise exception 'no such level' using errcode = 'P0002';
  end if;
  if now() < s.starts_at then raise exception 'not started' using errcode = '55000'; end if;
  lv := s.levels -> p_level;
  select p.game_xp + p.achievement_xp into have from private.season_progress(me, s.id) p;
  if have < coalesce((lv ->> 'xp')::int, 2147483647) then raise exception 'not reached' using errcode = '22023'; end if;
  if p_track = 'premium' then
    if not private.has_entitlement(me, 'season_pass:' || s.id) then raise exception 'premium track' using errcode = '42501'; end if;
    if now() >= s.ends_at then raise exception 'season over' using errcode = '55000'; end if;
  end if;
  if jsonb_typeof(lv -> p_track) is distinct from 'object' then return null; end if;
  insert into public.season_claims (owner, season, level, track) values (me, s.id, p_level, p_track)
  on conflict do nothing;
  return jsonb_build_object('season', s.id) || (lv -> p_track);
end;
$$;
-- create or replace keeps the grants.
