-- New games in the verified-session catalog (private.games, see 20261210000000_verified_sessions.sql),
-- with the same length, windows and win rule as a game of their kind already in it (the proposal's
-- GAME_PROFILES, src/progress/proposal/economy.ts). No economy number changes.
-- NOT APPLIED to any database: deploy with the rest of the release (docs/NEW_GAMES.md).
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('spin-bottle', 'short', '{party,quick}', 120, 300, 'none'),
  ('quiz-board', 'long', '{party,teams}', 480, 900, 'room'),
  ('geo-bee', 'medium', '{party,quick}', 180, 480, 'none'),
  ('dice-roulette', 'short', '{dice,party,quick}', 120, 300, 'none'),
  ('titanic', 'short', '{pregame,party,quick}', 120, 300, 'none')
on conflict (id) do nothing;
