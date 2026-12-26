-- Rollback of supabase/migrations/20270115000000_story_media.sql. Run by hand, never on a live database without a
-- backup. Live stories with a picture or a video go (they last a day anyway); reports keep their text.
-- The bucket stays, empty its files in the dashboard: without its policies no phone can open one.
-- One transaction: any error, and nothing has changed.

begin;
-- Give up rather than keep players waiting; nothing has changed then, run it again.
set local lock_timeout = '2s';

do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists stories_add on storage.objects;
  drop policy if exists stories_open on storage.objects;
  drop policy if exists stories_drop on storage.objects;
end;
$$;
drop function public.story_file_add(text), public.story_file_open(text), public.story_file_drop(text), public.story_share(text, jsonb), private.story_texts(jsonb);

delete from private.stories where body is null;
alter table private.stories drop constraint stories_body_or_media, drop column media, drop column texts, alter column body set not null;
drop index private.story_reports_media;
alter table private.story_reports drop column media;

-- As in 20261220000000_stories.sql.
drop function public.stories_feed();
create function public.stories_feed()
returns table (id uuid, handle text, name text, color text, mine boolean, body text, game text, created_at timestamptz, seen boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.me() as id)
  select s.id, p.handle, p.name, p.color, s.author = me.id, s.body, s.game, s.created_at,
    s.author = me.id or exists (select 1 from private.story_views v where v.story = s.id and v.viewer = me.id)
  from private.stories s, me, public.social_profiles p
  where p.user_id = s.author and s.expires_at > now() and (s.author = me.id or private.are_friends(me.id, s.author))
  order by s.author = me.id desc, p.name, s.author, s.created_at;
$$;
revoke all on function public.stories_feed() from public, anon;
grant execute on function public.stories_feed() to authenticated;

create or replace function public.story_report(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
begin
  if (select count(*) from private.story_reports where reporter = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports' using errcode = '54000';
  end if;
  insert into private.story_reports (story, author, body, reporter, reason)
  select s.id, s.author, s.body, me, left(coalesce(nullif(trim(p_reason), ''), 'reported'), 200)
  from private.stories s where s.id = p_id and s.author <> me and private.story_visible(me, p_id);
end;
$$;
commit;
