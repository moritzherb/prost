-- The Phase 3.3 games in the verified-session catalog (private.games, see
-- 20261210000000_verified_sessions.sql): War and Pairs, both played on one phone, so win is 'none'.
-- The windows are the proposal's GAME_PROFILES (src/progress/proposal/economy.ts). No economy number changes.
-- NOT APPLIED to any database: deploy with the rest of the release (docs/NEW_GAMES.md).
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('war', 'medium', '{cards,quick}', 240, 600, 'none'),
  ('pairs', 'medium', '{cards,quick}', 180, 480, 'none')
on conflict (id) do nothing;
