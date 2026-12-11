-- Cross Out in the verified-session catalog (private.games, see 20261210000000_verified_sessions.sql),
-- with the windows of a medium game already in it and a room win (the proposal's GAME_PROFILES,
-- src/progress/proposal/economy.ts). No economy number changes.
-- NOT APPLIED to any database: deploy with the rest of the release (docs/NEW_GAMES.md).
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('cross-out', 'medium', '{party,quick}', 180, 480, 'room')
on conflict (id) do nothing;
