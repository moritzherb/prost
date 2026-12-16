-- Undo supabase/migrations/20261220000000_stories.sql (by hand, only if needed). Stories, views and
-- story reports are dropped with their tables.

drop function public.story_report(uuid, text);
drop function public.story_seen(uuid);
drop function public.stories_feed();
drop function public.story_delete(uuid);
drop function public.story_post(text, text);
drop function private.story_cleanup();
drop function private.story_visible(uuid, uuid);
drop table private.story_reports;
drop table private.story_views;
drop table private.stories;
