-- The Phase 3.5 games in the verified-session catalog (private.games, see
-- 20261210000000_verified_sessions.sql): King's Corner, Elevens, 21 and Gin. Each is a room game
-- where every phone is one player and the game has a winner, so win is 'room'.
-- The windows are the proposal's GAME_PROFILES (src/progress/proposal/economy.ts). No economy number changes.
-- NOT APPLIED to any database: deploy with the rest of the release (docs/NEW_GAMES.md).
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('kings-corner', 'medium', '{cards}', 300, 720, 'room'),
  ('elevens', 'medium', '{cards}', 240, 600, 'room'),
  ('twenty-one', 'medium', '{cards,party}', 300, 720, 'room'),
  ('gin', 'medium', '{cards}', 240, 600, 'room')
on conflict (id) do nothing;
