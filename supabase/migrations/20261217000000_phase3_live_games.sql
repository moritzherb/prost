-- The Phase 3.6 games in the verified-session catalog (private.games, see
-- 20261210000000_verified_sessions.sql): Six Stack, Spoons and Kemp's. Each is a room game where
-- every phone is one player and the game has a winner (Kemp's: a winning team), so win is 'room'.
-- Spit is a mode of Speed and already counts as Speed.
-- The windows are the proposal's GAME_PROFILES (src/progress/proposal/economy.ts). No economy number changes.
-- NOT APPLIED to any database: deploy with the rest of the release (docs/NEW_GAMES.md).
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('six-stack', 'short', '{cards}', 120, 300, 'room'),
  ('spoons', 'medium', '{cards,party}', 300, 720, 'room'),
  ('kemps', 'medium', '{cards,party}', 300, 720, 'room')
on conflict (id) do nothing;
