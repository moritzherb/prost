-- Undo supabase/migrations/20261203000000_sync_rate_limit.sql (by hand, only if needed). Deploy a
-- sync-entitlements without the limit first: the current one refuses (503) when it can't ask.
drop function if exists public.claim_entitlement_sync(uuid);
drop table if exists private.entitlement_syncs;
