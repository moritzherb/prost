-- Undo 20261230000000_season_published.sql. Refuses while an unpublished season exists: without
-- the flag it would start earning XP and paying claims on its dates.
do $$
begin
  if exists (select 1 from public.seasons where not published) then
    raise exception 'an unpublished season exists; rolling back would launch it' using errcode = '55000';
  end if;
end;
$$;

create or replace function private.current_season()
returns text
language sql
stable
set search_path = ''
as $$
  select s.id from public.seasons s join private.season_rules r on r.season = s.id
  where now() >= s.starts_at and now() < s.ends_at
  order by s.starts_at desc limit 1
$$;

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
  if not found or p_track not in ('free', 'premium') or p_level < 0 or p_level >= jsonb_array_length(s.levels)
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

alter table public.seasons drop column published;
