-- prost! Premium: a per-user rate limit for the Edge Function sync-entitlements (each call costs a
-- RevenueCat API request). Not applied: it waits for the same approval as 20261201000000.
--   * private.entitlement_syncs: per user, the start of the current window and the calls in it.
--     Only a user id and a counter; no purchase data.
--   * public.claim_entitlement_sync(user): counts one call and says whether it may go ahead.
--     Only service_role (the Edge Function) may call it; the user id comes from the verified JWT
--     there, and the limits live here, so no request can choose them.
-- Rollback: supabase/rollbacks/20261203000000_sync_rate_limit_down.sql.

create table private.entitlement_syncs (
  user_id uuid primary key,
  window_start timestamptz not null,
  calls int not null check (calls >= 0)
);
revoke all on table private.entitlement_syncs from public, anon, authenticated;

-- At most 6 calls per user in 10 minutes (a start-up sync, a few purchases or restores). Calls
-- over the limit still count, so hammering keeps the window shut until it ends.
create or replace function public.claim_entitlement_sync(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  if p_user is null then return false; end if;
  insert into private.entitlement_syncs as s (user_id, window_start, calls)
  values (p_user, now(), 1)
  on conflict (user_id) do update set
    window_start = case when s.window_start <= now() - interval '10 minutes' then now() else s.window_start end,
    calls = case when s.window_start <= now() - interval '10 minutes' then 1 else least(s.calls + 1, 1000000) end
  returning calls into n;
  return n <= 6;
end;
$$;
revoke all on function public.claim_entitlement_sync(uuid) from public, anon, authenticated;
grant execute on function public.claim_entitlement_sync(uuid) to service_role;
