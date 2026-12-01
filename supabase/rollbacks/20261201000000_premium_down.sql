-- Undo supabase/migrations/20261201000000_premium.sql. Not a migration: run by hand, only if needed.
-- NOT reversible: the rows in entitlements, shared_content and content_reports are dropped with
-- their tables (entitlements come back from RevenueCat by re-running the migration and the sync;
-- shared presets and reports are gone for good: back them up first if they matter).
-- Everything that existed before (boards, backups and their functions) is left as it is.

drop function if exists public.report_content(text, text);
drop function if exists public.unshare_content(text);
drop function if exists public.get_content(text);
drop function if exists public.share_content(text, text, int, text, jsonb);
drop function if exists public.set_entitlements(uuid, jsonb);
drop function if exists public.my_entitlements();
drop function if exists private.has_entitlement(uuid, text);

drop table if exists public.content_reports;
drop table if exists public.shared_content;
drop table if exists public.entitlements;

-- Fails (on purpose) if anything else was put in this schema since.
drop schema if exists private;

-- "Delete my data" as the first migration had it.
create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then return; end if;
  delete from public.backups where owner = me;
  delete from public.boards where owner = me;
end;
$$;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
