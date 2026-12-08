-- Undo supabase/migrations/20261208000100_backup_sync.sql (by hand, only if needed).
-- Backups stay; Cloud Sync in the app then fails and asks for a new backup code.
drop function if exists public.sync_backup(jsonb);
