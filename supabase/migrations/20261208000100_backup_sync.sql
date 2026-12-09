-- Cloud Sync: keep this phone's backup up to date under the code it already has.
-- save_backup makes a new code every time; this one only replaces the data, so the code the
-- person wrote down keeps working. Returns false when this phone (this sign-in) has no backup yet:
-- the app then asks for a backup code first. The 4 MB check on public.backups still applies.

create or replace function public.sync_backup(p_data jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  update public.backups set data = p_data, updated_at = now() where owner = me;
  return found;
end;
$$;

revoke all on function public.sync_backup(jsonb) from public, anon;
grant execute on function public.sync_backup(jsonb) to authenticated;
