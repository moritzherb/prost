-- The four Phase 3.2 games in the verified-session catalog (private.games, see
-- 20261210000000_verified_sessions.sql): Sevens Out, Double Trouble, Ready Steady Go and
-- Luck of the Irish. The windows are the proposal's GAME_PROFILES (src/progress/proposal/economy.ts);
-- none of them names a winner, so win is 'none'. No economy number changes.
-- NOT APPLIED to any database: deploy with the rest of the release (docs/NEW_GAMES.md).
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('sevens-out', 'medium', '{dice,quick}', 240, 600, 'none'),
  ('double-trouble', 'medium', '{dice,party}', 300, 720, 'none'),
  ('ready-steady-go', 'short', '{dice,party,quick}', 120, 300, 'none'),
  ('luck-of-the-irish', 'short', '{party,quick}', 120, 300, 'none')
on conflict (id) do nothing;
