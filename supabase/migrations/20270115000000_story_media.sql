-- Stories are a picture or a video with texts on it (owner, 2026-12-26; decision D2 in
-- docs/PHASE4_ACCOUNTS.md), as on Instagram: among friends, for 24 hours. The files are in a private
-- bucket of Supabase Storage. Who may add, open and remove one is decided by the three functions at
-- the end. A story's file goes when its author's phone takes it off (net/social.ts); until then nobody
-- else can open it any more. Text stories (story_post) stay as they were; the app shows none.

alter table private.stories
  alter column body drop not null,
  -- "<author>/<uuid>.<ext>", its name in the bucket.
  add column media text unique check (media ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|mp4|mov|webm)$'),
  -- [{"t": text, "x": 0 to 1, "y": 0 to 1, "s": size, "c": "#rrggbb"}]
  add column texts jsonb not null default '[]',
  add constraint stories_body_or_media check (body is not null or media is not null);

-- The file of a reported story stays for whoever looks at the report.
alter table private.story_reports add column media text;
create index story_reports_media on private.story_reports (media);

-- The texts on a picture, checked, with nothing in them but what the app knows.
create function private.story_texts(p_texts jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  e jsonb;
  out jsonb := '[]';
begin
  if p_texts is null or jsonb_typeof(p_texts) <> 'array' or jsonb_array_length(p_texts) > 10 then
    raise exception 'bad texts' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(p_texts) loop
    if jsonb_typeof(e -> 't') is distinct from 'string' or jsonb_typeof(e -> 'x') is distinct from 'number' or jsonb_typeof(e -> 'y') is distinct from 'number'
      or jsonb_typeof(e -> 's') is distinct from 'number' or jsonb_typeof(e -> 'c') is distinct from 'string' then
      raise exception 'bad text' using errcode = '22023';
    end if;
    if char_length(trim(e ->> 't')) not between 1 and 200 or (e ->> 'x')::numeric not between 0 and 1 or (e ->> 'y')::numeric not between 0 and 1
      or (e ->> 's')::numeric not between 0.3 and 5 or (e ->> 'c') !~ '^#[0-9a-f]{6}$' then
      raise exception 'bad text' using errcode = '22023';
    end if;
    out := out || jsonb_build_object('t', e -> 't', 'x', e -> 'x', 'y', e -> 'y', 's', e -> 's', 'c', e -> 'c');
  end loop;
  return out;
end;
$$;

-- Share a file that was put into the bucket before: returns the story's id. At most 10 in 24 hours.
create function public.story_share(p_media text, p_texts jsonb default '[]')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.me();
  texts jsonb := private.story_texts(p_texts);
  new_id uuid;
begin
  if not private.is_permanent(me) then raise exception 'account needed' using errcode = 'P0003'; end if;
  -- One after the other: two at once would both find room for a tenth.
  perform private.lock_xp(me);
  if split_part(coalesce(p_media, ''), '/', 1) <> me::text or not exists (select 1 from storage.objects o where o.bucket_id = 'stories' and o.name = p_media) then
    raise exception 'no such file' using errcode = '22023';
  end if;
  perform private.story_cleanup();
  if (select count(*) from private.stories s where s.author = me) >= 10 then
    raise exception 'too many stories' using errcode = '54000';
  end if;
  insert into private.stories (author, media, texts) values (me, p_media, texts) returning stories.id into new_id;
  return new_id;
end;
$$;

-- As in 20261220000000_stories.sql, with the file and its texts.
drop function public.stories_feed();
create function public.stories_feed()
returns table (id uuid, handle text, name text, color text, mine boolean, body text, game text, created_at timestamptz, seen boolean, media text, texts jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.me() as id)
  select s.id, p.handle, p.name, p.color, s.author = me.id, s.body, s.game, s.created_at,
    s.author = me.id or exists (select 1 from private.story_views v where v.story = s.id and v.viewer = me.id), s.media, s.texts
  from private.stories s, me, public.social_profiles p
  where p.user_id = s.author and s.expires_at > now() and (s.author = me.id or private.are_friends(me.id, s.author))
  order by s.author = me.id desc, p.name, s.author, s.created_at;
$$;

-- As in 20261220000000_stories.sql; the report also names the file, and has the texts on it.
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
  insert into private.story_reports (story, author, body, media, reporter, reason)
  select s.id, s.author, coalesce(s.body, (select string_agg(e ->> 't', ' / ') from jsonb_array_elements(s.texts) e), ''), s.media, me, left(coalesce(nullif(trim(p_reason), ''), 'reported'), 200)
  from private.stories s where s.id = p_id and s.author <> me and private.story_visible(me, p_id);
end;
$$;

/* ---------- The files. Storage asks these three; a phone that calls one itself learns nothing new. ---------- */

-- Into your own folder, as an account, 30 at most (10 live ones, and what was not taken off yet).
create function public.story_file_add(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|mp4|mov|webm)$' and split_part(p_name, '/', 1) = auth.uid()::text and private.is_permanent(auth.uid())
    and (select count(*) from storage.objects o where o.bucket_id = 'stories' and o.name like auth.uid()::text || '/%') < 30;
end;
$$;

-- Your own, and what is in a friend's live story.
create function public.story_file_open(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(p_name, '/', 1) = auth.uid()::text
    or exists (select 1 from private.stories s where s.media = p_name and s.expires_at > now() and private.are_friends(auth.uid(), s.author))
$$;

create function public.story_file_drop(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(p_name, '/', 1) = auth.uid()::text and not exists (select 1 from private.story_reports r where r.media = p_name)
$$;

revoke all on function private.story_texts(jsonb) from public, anon, authenticated;
revoke all on function public.story_share(text, jsonb), public.stories_feed(), public.story_file_add(text), public.story_file_open(text), public.story_file_drop(text) from public, anon;
grant execute on function public.story_share(text, jsonb), public.stories_feed(), public.story_file_add(text), public.story_file_open(text), public.story_file_drop(text) to authenticated;

do $$
begin
  -- Supabase always has it. The databases of the other tests and of the rehearsal do not.
  if to_regclass('storage.objects') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('stories', 'stories', false, 52428800, array['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  create policy stories_add on storage.objects for insert to authenticated with check (bucket_id = 'stories' and public.story_file_add(name));
  create policy stories_open on storage.objects for select to authenticated using (bucket_id = 'stories' and public.story_file_open(name));
  create policy stories_drop on storage.objects for delete to authenticated using (bucket_id = 'stories' and public.story_file_drop(name));
end;
$$;
