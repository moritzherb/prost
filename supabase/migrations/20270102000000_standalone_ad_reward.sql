-- Owner decision: each verified standalone shop ad ("Watch an ad for coins") pays 5 Dice Coins.
-- Not applied anywhere. Rollback: supabase/rollbacks/20270102000000_standalone_ad_reward_down.sql.
--
-- Only the amount changes. The rest of 20270101000000_owner_decisions.sql stays as it is: at most
-- 3 paid ads per account and UTC day (so at most 15 Dice a day from this offer), counted only when
-- AdMob's verified callback arrives, reset at 00:00 UTC, separate from the unlimited post-game wheel.
-- The offer still stays off while ad_rules.enabled is false, which this migration does not touch.
-- The client never sends an amount: each ticket stores the amount when it is opened and the
-- callback pays exactly that.

update private.ad_rules set standalone_coins = 5;
