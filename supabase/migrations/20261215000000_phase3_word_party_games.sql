-- The Phase 3.4 games in the verified-session catalog (private.games, see
-- 20261210000000_verified_sessions.sql): 20 Words or Less, Reverse Charades and Pizza Box, all
-- played on one phone, so win is 'none'.
-- The windows are the proposal's GAME_PROFILES (src/progress/proposal/economy.ts). No economy number changes.
-- NOT APPLIED to any database: deploy with the rest of the release (docs/NEW_GAMES.md).
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('twenty-words', 'medium', '{party,quick}', 180, 480, 'none'),
  ('reverse-charades', 'medium', '{party,teams}', 300, 720, 'none'),
  ('pizza-box', 'medium', '{party,pregame}', 300, 720, 'none')
on conflict (id) do nothing;
