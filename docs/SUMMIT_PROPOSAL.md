# Summit / Gipfelsturm: new design, for approval

Status: proposal only. Replaces the eight-stage version in `docs/PHASE3_PLAN.md` section 7, which you asked not to build. Summit and Gipfelsturm are working titles. Nothing is implemented.

The eight-stage version followed a fixed ladder of melds, one per round, with penalty points for cards left in hand. This version changes the progression, the objectives, the scoring, the words on screen and how it looks.

## The idea

Every player climbs the same mountain. Each round you pick a route for your hand, and finishing it climbs you a set number of metres. Harder routes climb further. The first to stand at 3,000 m wins.

## Cards and players

- 2 to 6 players, each on their own phone (hidden hands, Q10). Free.
- Two standard 52-card decks and 4 Jokers (108 cards). A Joker is an ice axe: it stands for any card in a route.
- 10 cards each. The rest is the stock; one card starts the discard pile.

## Words used on screen

| Summit word | Meaning |
| --- | --- |
| Rope | A run of consecutive values, any suits (Ace low or high, no wrap from King to 2) |
| Cairn | Cards of the same value |
| Ridge | Cards of one suit, any values |
| Ice axe | A Joker |
| Route | The goal for one round, for example "a Rope of 4 and a Cairn of 3" |
| Camp | Where you lay your finished route down |
| Last light | The final turn everyone else gets once someone has made camp |

## The mountain and its bands

The mountain has three bands. Your altitude decides which routes you can pick.

| Band | Altitude | Example routes and what they climb |
| --- | --- | --- |
| Foothills | 0 to 999 m | two Cairns of 3: +300 m; a Rope of 4 and a Cairn of 2: +400 m; a Ridge of 5: +400 m |
| High ridge | 1,000 to 1,999 m | a Rope of 6: +500 m; a Cairn of 4 and a Rope of 3: +600 m; a Rope of 4 in one suit: +700 m |
| Summit push | 2,000 m and up | a Rope of 7: +700 m; two Cairns of 4: +800 m; a Rope of 5 in one suit: +900 m |

Each band has a deck of route cards. At the start of a round three routes from your band are shown, after the deal. You pick one in secret before your first turn. Several players may pick the same route.

## A round

1. Deal 10 each, turn up a weather card (below), show the routes, everyone picks one.
2. On your turn: take the top card of the stock or of the discard pile, then make camp if your hand holds your whole route, then discard one card.
3. The first player to make camp gets +100 m on top of their route (first on the trail). Everyone else gets Last light: one more turn to make camp.
4. Everyone who made camp climbs their route's metres. Nobody loses metres for cards left in hand.
5. The next round is dealt by the next player.

There are no hits on other players' camps and no penalty points.

## Weather

One weather card per round, shown before the routes. It changes one thing for that round only:

| Weather | Effect |
| --- | --- |
| Clear | Nothing changes |
| Whiteout | The discard pile is closed: draw from the stock only |
| Tailwind | Ropes may wrap: Queen, King, Ace, 2 |
| Thin air | Hands are 9 cards instead of 10 |
| Avalanche | At the end of the round, players who didn't make camp slide down 100 m (never below the start of their band) |

## Catching up

A player who missed camp in two rounds in a row gets a guide: next round they may pick from the three routes of the band below theirs, at that route's metres. It keeps someone stuck at the back in the game without slowing down the leaders.

## Winning

At the end of a round, whoever stands at 3,000 m or higher wins. If several do, the highest altitude wins; if that's equal too, the one with fewer cards left in hand that round.

## How it looks

- A side view of a mountain with three coloured bands, the 1,000 m and 2,000 m lines marked, and every player's climber on it at their altitude.
- Route cards look like trail signs: the route drawn as small card shapes, and the metres it climbs.
- Making camp puts up a small tent next to your climber; the climb itself animates along the slope (transform and opacity only).
- The weather card sits next to the stock for the whole round.

## What I need from you

1. Approve this design, or say what to change.
2. The numbers to confirm: 10 cards a hand, 3,000 m to win, the metres per route, +100 m for being first, the five weather cards.
3. The name: keep Summit / Gipfelsturm, or choose another.
