-- Phase 4.5 (docs/PHASE4_ACCOUNTS.md): Stories. A short text (up to 120 characters) with an optional
-- game, seen by friends for 24 hours. Seen is kept per viewer; every story can be reported. No photos
-- (decision D2 is open). Written and tested in PGlite only; NOT applied to any database.

create table private.stories (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.social_profiles (user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 120),
  game text check (game ~ '^[a-z0-9-]{1,40}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index stories_author on private.stories (author, created_at);
create index stories_expires on private.stories (expires_at);

create table private.story_views (
  story uuid not null references private.stories (id) on delete cascade,
  viewer uuid not null references public.social_profiles (user_id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (story, viewer)
);

-- A copy of what was reported, so the report outlives the story's 24 hours.
create table private.story_reports (
  id bigint generated always as identity primary key,
  story uuid not null,
  author uuid not null,
  body text not null,
  reporter uuid not null references public.social_profiles (user_id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 200),
  created_at timestamptz not null default now()
);
create index story_reports_reporter on private.story_reports (reporter, created_at);

-- The caller may see this story: their own, or a friend's, and not expired.
create function private.story_visible(p_me uuid, p_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from private.stories s
    where s.id = p_id and s.expires_at > now() and (s.author = p_me or private.are_friends(p_me, s.author))
  )
$$;

-- Expired stories off the server. Runs with every new story; the owner may also schedule it.
create function private.story_cleanup()
returns void
language sql
set search_path = ''
as $$ delete from private.stories where expires_at <= now() $$;

-- Post a story: returns its id. At most 10 in 24 hours.
create function public.story_post(p_body text, p_game text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  body text := trim(coalesce(p_body, ''));
  new_id uuid;
begin
  if char_length(body) not between 1 and 120 then raise exception 'bad story' using errcode = '22023'; end if;
  if p_game is not null and p_game !~ '^[a-z0-9-]{1,40}$' then raise exception 'bad game' using errcode = '22023'; end if;
  perform private.story_cleanup();
  if (select count(*) from private.stories where author = me) >= 10 then
    raise exception 'too many stories' using errcode = '54000';
  end if;
  insert into private.stories (author, body, game) values (me, body, p_game) returning stories.id into new_id;
  return new_id;
end;
$$;

create function public.story_delete(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$ delete from private.stories where id = p_id and author = private.me() $$;

-- Your own and your friends' stories, oldest first per person, with whether you have seen each.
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

create function public.story_seen(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
begin
  if private.story_visible(me, p_id) then
    insert into private.story_views (story, viewer) values (p_id, me) on conflict do nothing;
  end if;
end;
$$;

-- Report a story you can see (not your own). 20 reports a day, as for shared content.
create function public.story_report(p_id uuid, p_reason text)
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

revoke all on table private.stories, private.story_views, private.story_reports from public, anon, authenticated;
revoke all on function private.story_visible(uuid, uuid), private.story_cleanup() from public, anon, authenticated;
revoke all on function public.story_post(text, text), public.story_delete(uuid), public.stories_feed(), public.story_seen(uuid),
  public.story_report(uuid, text) from public, anon;
grant execute on function public.story_post(text, text), public.story_delete(uuid), public.stories_feed(), public.story_seen(uuid),
  public.story_report(uuid, text) to authenticated;
