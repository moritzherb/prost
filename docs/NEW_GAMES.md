# New games and Shot-o-Clock

Spin the Bottle, Quiz Board, Geography Bee, Dice Roulette, Low Tide, Who am I? and the app-wide Shot-o-Clock. (Titanic came with them and was taken out again in December 2026, like Sevens Out.) The plan written before the work is in `NEW_GAMES_PLAN.md`; this file describes what was built.

## Spin the Bottle (`src/games/spin-bottle/`)

A board with a bottle on it and a Spin button, nothing else. One phone only; the crew isn't needed.

- Where it stops is drawn first with `fairIndex()` (`src/lib/random.ts`, `crypto.getRandomValues` with rejection sampling): a whole degree from 0 to 359, so every direction is equally likely. The bottle then turns 4 to 6 whole turns plus whatever is needed to reach that degree.
- It eases out over 4.2 s (`cubic-bezier(0.15, 0.55, 0.12, 1)`); with reduced motion it takes 0.7 s. The button is off while it turns.
- The angle is stored, so a reload shows the bottle where it stopped.

## Low Tide (`src/games/low-tide/`)

A card game for 2 to 8 players, on one phone or in a room (Ebbe in German). Everyone has twelve cards in three rows of four, two of them open, and swaps high numbers for low ones. It belongs to the same family as the public card game Golf. Game rules are free to use; names, drawings and rule texts are not, so name, deck, drawings and words are our own. No other game's name belongs in it.

- The deck has 140 cards: eight pearls (-2), ten shells (-1), fourteen dry cards (0) and nine each of 1 to 12. The water on a card stands as high as its number.
- A turn: take from the pile and put it in place of one of your cards, or draw from the stock and either swap it in or toss it and turn one of your cards over. The stock is shuffled from the pile when it runs out.
- Three equal open cards in a column are washed away and count nothing.
- Who has everything open ends the round after one more turn for each of the others. Who ended it without having the fewest points alone counts double, if the points are above zero.
- The highest total of open cards starts the first round, later rounds are started by who ended the one before. At 100 points in all the game ends, and the fewest points win. Equal points share the win; a shared win is reported to the server without a winner.
- Rooms: the host's phone deals and checks every move. Other phones get a face-down card without its number and the stock without its cards (`private.test.ts`).

## Who am I? (`src/games/who-am-i/`)

The game with the note on the forehead, for 2 to 12 phones in a room (Wer bin ich? in German). There is no one-phone version: every phone must show something else.

- Everyone writes a name for one other player. Who writes for whom is drawn as a ring, so everyone writes once, gets one name and never writes their own. A name can be changed until the last one is in.
- Once all have written, every phone gets the names of all the others. Its own player's name is not sent to it, and the host's phone does not show it (`viewFor`, `logic.test.ts`).
- Questions are asked out loud. "I guessed it" shows the own name on the own phone and a tick on everyone's. The host can show all names, which ends the round.
- Nobody wins, so the server hears no winner.
- Limitations: whoever wrote your name knows it, as on paper. If somebody leaves while others write, the host has to leave the game and open it again.

## Dice Roulette (`src/games/dice-roulette/`)

Six cups numbered 1 to 6 start empty. Players take turns rolling (the roll is a fair draw; the die only tumbles for show). If that cup is empty, the player fills it; if it is full, the player drinks it and it is empty again. It goes on as long as the table likes. Options sit behind the settings button next to the close button: the glass type (tumbler, beer mug, wine glass, water glass; can be changed any time) and the mode, chosen before the first roll: Classic, or Clean table (all six cups start full, an empty cup that comes up is skipped, and whoever empties the last one ends the game). The cups stand on the plain page, with no table drawn. One phone; the game is saved, so a reload keeps the cups and whose turn it is.

## Quiz Board (`src/games/quiz-board/`)

A category board quiz in the style the task called "Jeopardy". It is named Quiz Board (Quiz-Tafel in German) because "Jeopardy!" is a registered trademark; the content and design are original.

- 12 original categories with 5 clues each, in English and German (`clues.ts`, separate from the logic). The setup asks how many categories (2 to 5, 5 by default) and which; the places nobody chose are drawn at random. Values are 200 to 1000 points.
- Flow: the player whose turn it is picks a clue; the clue appears letter by letter; buzzers are open from the start and the first buzz pauses the writing (a wrong verdict lets it go on); the first buzz wins; the quizmaster judges. Right adds the value, marks the clue done and gives that player the turn. Wrong subtracts the value, locks the player out of that clue and reopens the buzzers. When nobody is left, or the quizmaster chooses, the answer is shown and the clue is closed.
- The reveal is part of the state (`shown`, per mille of the clue), so every phone shows the same amount and a reload carries on from there. The quizmaster can show the whole clue at once.
- `judge()` only acts for the clue that is open and the player who buzzed, so a second tap on Right or Wrong changes nothing (no duplicate score changes).
- Rooms: the host is the quizmaster; the other phones are players with a big buzzer. A guest may only change the state by buzzing (`validGuestBuzz`); the host takes the first buzz built on the current version, so the winner is decided by the host's state, never by client clocks. The host's state is saved per room, so a reloaded host carries on.
- One phone: the quizmaster taps who buzzed and can peek at the answer by holding the Peek button (the answer shows in a popup while held). The bottom of the screen has a fixed height, so nothing moves when someone buzzes.
- Results: ranking with shared places, winner, play again or back.

## Geography Bee (`src/games/geo-bee/`)

- Four things to find: Countries (a country's name is shown, players pin it on the world map), Capitals ("Where is the capital of …?", on the world map), Big cities (one of the 53 biggest cities in the world, at most three per country) and Cities of a country (a country map and a city name; the country is picked from a scrolling list). Capitals and big cities come from `data/places.json`, built by `tools/geo-places.mjs` from Natural Earth; a capital is scored by great-circle distance on the world scale.
- Supported scope: 135 countries are asked in world mode (Natural Earth countries with an estimated population of at least 2.5 million; 176 are drawn). Country mode has 10 maps: Germany, Austria, Switzerland, France, Italy, Spain, the United Kingdom, the United States, Australia and Japan, each with a curated list of large cities in English and German.
- Maps are drawn by the app (`GeoMap.tsx`, SVG, equirectangular projection; country maps are corrected by the cosine of the middle latitude). The tap position is inverted exactly to latitude and longitude. Pan by dragging, zoom by pinching, the mouse wheel or the + and − buttons, reset with ⤢. Players can move their pin until they confirm.
- Distance: great-circle distance (haversine, Earth radius 6371 km). In world mode a pin inside the country counts as 0 km; otherwise the distance to the nearest point of its border.
- Score per round: `points = round(5000 × e^(−km / scale))`, so 5000 is the maximum. The scale is 2000 km in world mode and, in country mode, a tenth of the map's diagonal (at least 20 km). Tested in `logic.test.ts`.
- Rounds: 3 to 10, 5 by default. The final standings show total points, average distance and each player's best guess. The round, results and end screens do not scroll; only the table of points does.
- One phone: the phone is passed from player to player, and the map is only shown after "I'm {name}". Rooms: every phone pins on its own; others' pins stay hidden until the round's results; a guest may only add its own single guess (`validGuestGuess`); the results come when everybody has pinned or when the host shows them; only the host moves on.

### Map data and licensing

- Source: Natural Earth (public domain, no attribution required; the app names it nowhere since December 2026), files `ne_110m_admin_0_countries`, `ne_50m_admin_0_countries` and `ne_10m_populated_places_simple` from `https://github.com/nvkelso/natural-earth-vector`.
- `tools/geo-data.mjs` simplifies and quantises the shapes into `src/games/geo-bee/data/world.json` and `countries.json`, both committed. They load lazily in their own chunks (about 37 kB and 40 kB gzipped).
- No map library, no tile server, no API key. It works offline.

## Cross Out (`src/games/cross-out/`)

Only for rooms: every player uses their own phone. Each player has a grid of tiles (3×3, 4×4 or 5×5), and everyone shares one board with the numbers 1–36, 1–64 or 1–100 mixed up. The caller taps a number that isn't circled yet. While the others look for it on the board, the caller crosses out tiles. The first player to draw a ring round that number stops the caller and calls next. Whoever crosses out their whole grid first wins. If the board runs out first, most crossed tiles win.

- **Drawing, not tapping.** A cross is two fairly straight diagonal lines that lean opposite ways, stay in one tile and meet near its middle (`readCross`). A circle is a closed loop with exactly one number's centre inside it (`readCircle`, winding number). Taps, dashes, scribbles and loops round two numbers never count.
- **No speed tricks.** A second finger on the surface spoils the stroke ("One finger at a time"), crosses closer than 250 ms are ignored, and a wrong ring locks that phone's board for 2 s.
- **Fair first ring.** The host phone keeps the game and applies moves in the order they arrive (`applyAction`), so only the first right ring counts, and crosses only count while the caller's number is still being looked for. Guests queue their moves and resend them until the host confirms.
- **Live views.** Hunters see the caller's grid filling in. The caller sees the board, small, with the called number marked.
- The host can skip a caller who has left, or move on when nobody is left to look.



An app-wide event, not a game. When it's on, a random timer runs (3 to 8 minutes by default; the range can be set from 1 to 60 minutes, and `cleanRange` repairs a reversed or empty range). When it fires, every participating phone covers the screen with a colour and its name, very large and turned sideways, rings once (if sounds are on) and pauses the game underneath.

### State machine (`logic.ts`, 22 tests)

- States: off; waiting (a due time is set); event active (an event id and a colour). The state holds an absolute due time, not a running timer.
- Transitions: `enable`, `disable`, `tick` (fires when due), `close(eventId, again)`, `rescope`, `resumeAfter`. Each is idempotent: a tick with nothing due changes nothing; a close for an event that is not the current one changes nothing.
- Scope: `app` (the setting in Settings) or `night:<id>:<start time>` (a Game Night with its Shot-o-Clock switch on, from the moment that night is started). A scope change starts the schedule over and drops the old scope's event, so a timer from an earlier night never fires in a new one.
- The state is saved, so an event survives a reload. The due time is checked on a short interval and again on `visibilitychange`, `focus` and `pageshow`, so an event that came due while the phone was locked or in the background shows when it comes back.

### Closing

- The X sits at the top left of the sideways frame. Taps anywhere else on the overlay do nothing, so it is not closed by accident.
- The X opens a dialog: "Start another timer" (a new due time) or "Don't start another timer" (switches off where it was switched on: the setting, or tonight's night only). The game then carries on exactly where it was; nothing is reset or replayed.

### Rooms

- The host phone runs the schedule (its own setting or night decides) and shares the state under the room key `soc`. Guests cannot write it (`guestMove` refuses everything), so they can't switch it off for everyone.
- A guest's X closes only that phone's colour screen. Until the host closes the event, the guest sees "Waiting for {host} to carry on…" and the game stays paused.
- While a phone is in a room its own local schedule is suspended; afterwards `resumeAfter` gives it a fresh due time instead of firing at once.

### Pausing games (`src/lib/hold.ts`)

While an event shows, or a guest is waiting for the host, the app is held: `#root` is made `inert`, so nothing underneath can be tapped, and games read `useHeld()` to stop their own clocks.

Games whose clocks or automatic steps wait while held: Horse Race (auto mode), Bus Driver (auto next), Beat the Deck (time limit), Mega Tic-Tac-Toe (move clock), Pub Quiz (Speed mode), Speed (3-2-1 start), Number Flip (time attack), Quiz Board (clue reveal), the party cards' chug clock and countdowns, and Trash (auto toss).

Limitations:

- Short animation delays of about 2 seconds or less (a card flip shown before the next step, a toast, a wheel slowing down, a vote result) are not held. They finish under the overlay; no move is made by them that a player would otherwise have made.
- In a room a guest's state is visible to its phone, so a technical player could read other players' pins in Geography Bee before the results. The game does not hide them cryptographically.
- In a room only the host checks the due time. If the host phone is locked, the event waits until it is back.
- The ring needs audio to have been unlocked by an earlier tap. On a phone that was never tapped (a fresh reload) it may stay silent; the colour screen still shows.

## Game Night

A Game Night plan has a Shot-o-Clock switch. Starting the night starts its own schedule; ending or editing it updates the schedule at once. "Don't start another timer" during a night stops it for that night only and leaves the setting alone. The new games can be added to a plan like the others. The plan's sheet has the bin next to the title (two taps to delete) and "Start the night" above "Done"; starting goes straight to the first game. While a night is on, every end screen with "Play again" or "Back to games" also has "Back to Game night", and so does the quit sheet (between "Quit game" and "Keep playing").

## Backend and deployment

- New migration `supabase/migrations/20261211000000_new_games.sql` adds the five games to the server's game catalogue (`private.games`) with the same durations, tags and XP limits as existing games of the same length. It is **not applied to production** (staging has it). Until it is applied to production, finished games of the new types earn no verified XP; everything else works.
- New migration `supabase/migrations/20261212000000_cross_out.sql` adds Cross Out the same way (medium length, room win). It is also **not applied to production** (staging has it).
- New migration `supabase/migrations/20261213000000_phase3_dice_games.sql` adds Sevens Out, Double Trouble, Ready Steady Go and Luck of the Irish (no winner, `win = 'none'`). It is also **not applied to production** (staging has it); see `docs/PHASE3_BATCH_3_2.md` for the order and rollback.
- New migration `supabase/migrations/20261214000000_phase3_open_card_games.sql` adds War and Pairs the same way. It is also **not applied to production** (staging has it).
- New migration `supabase/migrations/20261215000000_phase3_word_party_games.sql` adds 20 Words or Less (taken out of the app in December 2026), Reverse Charades and Pizza Box the same way. It is also **not applied to production** (staging has it).
- New migration `supabase/migrations/20261216000000_phase3_hand_games.sql` adds King's Corner, Elevens, 21 and Gin the same way, with `win = 'room'`. It is also **not applied to production** (staging has it).
- New migration `supabase/migrations/20261217000000_phase3_live_games.sql` adds Six Stack, Spoons and Kemp's the same way, with `win = 'room'`. Spit is a mode of Speed and needs no entry. It is also **not applied to production** (staging has it).
- New migration `supabase/migrations/20270113000000_low_tide.sql` adds Low Tide the same way, with `win = 'room'`. It is **not applied anywhere**, neither on staging nor in production.
- New migration `supabase/migrations/20270114000000_who_am_i.sql` adds Who am I? the same way (medium length, `win = 'none'`). It is **not applied anywhere** either.
- `src/progress/proposal/economy.ts` lists the five games (and Cross Out, Low Tide and Who am I?) with numbers copied from comparable games, so the season economy model does not change; `docs/SEASON_ECONOMY_PROPOSAL.md` only gained their table rows.
- No new dependency, service or API key.

## Still to test on real phones

All checks so far ran in desktop Chromium with a phone-sized window and touch emulation, never on a device. Still needed: pinch zoom and the map gestures on iOS and Android; the sideways colour screen and the ring in the store app's WebView; a locked phone coming back during a due event; rooms across real networks; Cross Out's cross and ring recognition with real fingers (the limits in `readCross`/`readCircle` may need loosening or tightening).
