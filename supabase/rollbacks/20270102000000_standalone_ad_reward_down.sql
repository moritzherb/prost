-- Rollback of supabase/migrations/20270102000000_standalone_ad_reward.sql. Run by hand, never on a
-- live database without a backup. Empties the amount again, which hides the standalone offer.
-- Tickets already opened keep their stored amount, and nothing paid is taken back.
update private.ad_rules set standalone_coins = null where standalone_coins = 5;
