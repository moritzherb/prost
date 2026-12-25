-- Low Tide in the list of games the server counts (private.games, 20261210000000_verified_sessions.sql):
-- the same length, windows and win as 5000 and President, no economy number changes. Until it is
-- applied the game plays as usual and earns nothing.
insert into private.games (id, length, categories, floor_s, full_s, win) values
  ('low-tide', 'long', '{cards}', 480, 1200, 'room')
on conflict (id) do nothing;
