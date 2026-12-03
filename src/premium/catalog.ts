import { tx } from '../i18n';
import { grants, type Entitlement } from './entitlements';
import { openPaywall } from './paywallStore';
import { getEntitlements, useEntitlements } from './store';

/*
 * Every Premium feature in the app, in one place: what it needs and what the paywall says about it.
 * A feature joins this list in the phase that builds it (docs/PREMIUM_FEATURE_MATRIX.md).
 */
export interface Feature {
  /** A game id, or a Hub area. */
  area: string;
  /** English; render with t(). */
  name: string;
  /** English; render with t(). */
  description: string;
  requires: Entitlement;
  /** Free users may look at it (a design on a preview table) without using it. */
  preview: boolean;
  /** Works without a connection. */
  offline: boolean;
  /** Needs the backend (sharing, friends). */
  cloud: boolean;
}

const local = (area: string, name: string, description: string): Feature => ({ area, name, description, requires: 'premium', preview: false, offline: true, cloud: false });

export const FEATURES = {
  'number-flip.tournament': local('number-flip', tx('Tournament'), tx('Scores add up over the rounds. Lowest total wins.')),
  'number-flip.survival': local('number-flip', tx('Survival'), tx('3 lives each. The highest score of a round loses one. Last one standing wins.')),
  'number-flip.daily': local('number-flip', tx('Daily challenge'), tx('Today’s dice, the same for everyone who plays today. One box each: beat the others, and your best.')),
  'bus-driver.roads': local('bus-driver', tx('Diamond and Zigzag roads'), tx('Drive the bus over a diamond or a zigzag of cards instead of the classic road.')),
  'bus-driver.length': local('bus-driver', tx('Ride length'), tx('A short or a long ride, on any road. A miss never costs more than on the classic ride.')),
  'bus-driver.custom-ride': local('bus-driver', tx('Custom rides'), tx('Build your own ride: road, length, which questions in which order, and what a miss does. Save it, and share it with friends.')),
  'five-thousand.rules': local('five-thousand', tx('Custom rules'), tx('Play to 3,000, 10,000 or any target, set the entry threshold and the penalty, and save, share and load your rule sets. What the dice are worth never changes.')),
  'five-thousand.teams': local('five-thousand', tx('Team mode'), tx('Two or more teams: teammates take turns and add to one team score, first team to exactly 5,000 wins.')),
  'maexchen.house-rules': local('maexchen', tx('House rules'), tx('Choose your house rules: the blind shake, equal values, what a Mäxchen costs. Save, share and load them.')),
  'maexchen.scoring': local('maexchen', tx('Points and lives'), tx('Play for penalty points or lives instead: the last one standing, or the fewest points, wins.')),
  'maexchen.tournament': local('maexchen', tx('Tournament'), tx('A set number of rounds; penalty points add up, the fewest wins overall.')),
  'schweinerei.risk': local('schweinerei', tx('Risk mode'), tx('Every scoring throw counts double, but a Faule Sau also costs 10 points from your pen.')),
  'schweinerei.tournament': local('schweinerei', tx('Tournament'), tx('Best of 3, 5 or 7 games: who wins the most games wins the tournament.')),
  'schweinerei.challenges': local('schweinerei', tx('Custom challenges'), tx('Make your own bonus throws and rule sets: save, share and load them.')),
  'kings-cup.rules': local('kings-cup', tx('Your own rules'), tx('Write your own rule for every card, from Ace to King. Save, share and load your rule sets.')),
  'kings-cup.deck': local('kings-cup', tx('Your own deck'), tx('Choose which cards are in the deck and how many of each: up to 52 cards, 1 to 4 Kings.')),
  'klatschen.deck': local('klatschen', tx('Your own decks'), tx('Turn cards on and off, choose how many of each, and add cards of your own. Save, share and load your decks.')),
  'fuck-the-dealer.rules': local('fuck-the-dealer', tx('Custom rules'), tx('Your own order of the values, how many misses move the deck on, what a right guess saves, points instead of sips, and house rules. Save, share and load them.')),
  'fuck-the-dealer.modes': local('fuck-the-dealer', tx('Reverse Dealer and Survival'), tx('Reverse: misses fill the dealer’s pot to hand out. Survival: a card missed twice costs a life, last one in wins.')),
  'palace.rules': local('palace', tx('Special cards'), tx('Choose what the 2, 3, 7 and 10 do: start again, copy, lower, clear the pile, or nothing. Save, share and load your rules.')),
  'palace.modes': local('palace', tx('Chaos and Hardcore'), tx('Chaos: an 8 skips the next player, a Jack turns the direction round. Hardcore: no risking it from the stock, and four of a kind don’t clear the pile.')),
  'palace.tournament': local('palace', tx('Tournament'), tx('3, 5 or 7 games: who wins the most games wins the tournament.')),
  'president.rules': local('president', tx('Custom rules'), tx('How many cards the Asshole hands over, or no exchange at all. Save, share and load your rules.')),
  'president.modes': local('president', tx('Chaos and Reverse'), tx('Chaos: four of a kind starts a revolution, low beats high until the round ends. Reverse: low beats high from the start.')),
  'president.tournament': local('president', tx('Tournament'), tx('3, 5 or 7 rounds: the better your place each round, the more points. Most points wins.')),
  'arschloch.rules': local('arschloch', tx('Custom rules'), tx('Which four (or three) cards make the Asshole, and what four of a kind hand out. Save, share and load your rules.')),
  'arschloch.modes': local('arschloch', tx('Double Trouble and No Mercy'), tx('Double Trouble: two values make the Asshole. No Mercy: every card has to be said higher than the one before.')),
  'arschloch.tournament': local('arschloch', tx('Tournament'), tx('3, 5 or 7 games: who is the Asshole the fewest times wins.')),
  'speed.rules': local('speed', tx('Custom rules'), tx('A hand limit of 3 to 7 and 10 to 20 cards each to start with. Save and share the whole match.')),
  'speed.modes': local('speed', tx('Best of, Sudden Death, Team Relay'), tx('Best of 3 or 5; Sudden Death: one short game with 10 cards each; Team Relay: two teams take turns, a duel each.')),
  'horse-race.settings': local('horse-race', tx('Race settings'), tx('A track of 3 to 12 rows and fewer side cards. Save and share the whole race.')),
  'horse-race.modes': local('horse-race', tx('Championship and Mystery Race'), tx('Championship: 3 or 5 races for points, the best total wins. Mystery Race: side cards can boost an Ace, send it back or stop it.')),
  'horse-race.betting': local('horse-race', tx('Betting rules'), tx('Bet points instead of sips, and set the most anyone can stake.')),
  'trash.rules': local('trash', tx('Custom rules'), tx('Jacks wild, wild but fixed, or dead; Kings wild too. Save, share and load your rules.')),
  'trash.modes': local('trash', tx('Speed and Chaos Trash'), tx('Speed: a round won costs two slots. Chaos: a Queen you throw away turns one of the other side’s cards back down.')),
  'trash.setup': local('trash', tx('Starting setup'), tx('Start with 4 to 10 slots each instead of 10.')),
  'trash.tournament': local('trash', tx('Tournament'), tx('3, 5 or 7 matches: who wins the most matches wins the tournament.')),
  'rat-screw.rules': local('rat-screw', tx('Slap rules'), tx('Turn slap rules on and off and add combinations of your own. Save, share and load them.')),
  'rat-screw.modes': local('rat-screw', tx('Chaos and Survival'), tx('Chaos: a 7 turns the direction round. Survival: a wrong slap costs one of 3 lives instead of cards.')),
  'rat-screw.tournament': local('rat-screw', tx('Tournament'), tx('3, 5 or 7 games: who wins the most games wins the tournament.')),
  'color-clash.modes': local('color-clash', tx('Chaos and Reverse'), tx('Chaos: +2 and +4 answer each other. Reverse: play starts the other way round, and the next number down goes on in any colour.')),
  'color-clash.deck': local('color-clash', tx('Your own deck'), tx('Which colours, and how many of each card there is. Only the cards the game already has. Save, share and load your decks.')),
  'color-clash.jump-in': local('color-clash', tx('Dazwischen werfen'), tx('Hold the very same card as the one just played? Throw it in out of turn, and play goes on from you.')),
  'color-clash.tournament': local('color-clash', tx('Tournament'), tx('3, 5 or 7 games: who wins the most games wins the tournament.')),
  'cosmetics.wheel': { ...local('collection', tx('Wheels'), tx('Neon, gold or candy: how the Who Drinks? wheel looks, moves and sounds. Only the look changes, never the game.')), preview: true },
  'cosmetics.talk-card': { ...local('collection', tx('Card designs'), tx('Neon, paper or gold cards for Princess/King Treatment and He’s a 10, but… Only the look changes, never the game.')), preview: true },
  'who-drinks.packs': local('who-drinks', tx('Card packs'), tx('More cards to play, pack by pack. Turn each one on or off.')),
  'who-drinks.cards': local('who-drinks', tx('Cards of your own'), tx('Write your own cards, with categories of your own. Change or delete them any time.')),
  'who-drinks.filters': local('who-drinks', tx('Category filters'), tx('Turn categories on and off: only the cards you want.')),
  'who-drinks.presets': local('who-drinks', tx('Saved decks'), tx('Save your packs, cards and filters as a deck, share it with a code, load your friends’ decks.')),
  'princess-treatment.packs': local('princess-treatment', tx('Card packs'), tx('More cards to play, pack by pack. Turn each one on or off.')),
  'princess-treatment.cards': local('princess-treatment', tx('Cards of your own'), tx('Write your own cards, with categories of your own. Change or delete them any time.')),
  'princess-treatment.filters': local('princess-treatment', tx('Category filters'), tx('Turn categories on and off: only the cards you want.')),
  'princess-treatment.presets': local('princess-treatment', tx('Saved decks'), tx('Save your packs, cards and filters as a deck, share it with a code, load your friends’ decks.')),
  'ten-but.packs': local('ten-but', tx('Card packs'), tx('More cards to play, pack by pack. Turn each one on or off.')),
  'ten-but.cards': local('ten-but', tx('Cards of your own'), tx('Write your own cards, with categories of your own. Change or delete them any time.')),
  'ten-but.filters': local('ten-but', tx('Category filters'), tx('Turn categories on and off: only the cards you want.')),
  'ten-but.presets': local('ten-but', tx('Saved decks'), tx('Save your packs, cards and filters as a deck, share it with a code, load your friends’ decks.')),
  'who-drinks.scoring': local('who-drinks', tx('Without alcohol'), tx('Play for points, or with harmless tasks only: no drinking fates on the wheel.')),
  'princess-treatment.verdicts': local('princess-treatment', tx('Your own verdicts'), tx('Your own pair of answers instead of Bare Minimum and Treatment: Green Flag or Red Flag, 10/10 or Dealbreaker, with colours and icons.')),
  'ten-but.modes': local('ten-but', tx('Your own modes'), tx('Your own wording, like “They’re a 10, but…”, under names of your own.')),
  'beat-the-deck.difficulty': local('beat-the-deck', tx('Difficulty'), tx('5, 9 or 12 places, and easy (the same rank counts as right), normal or hard (never the same place twice in a row).')),
  'beat-the-deck.modes': local('beat-the-deck', tx('Survival, Time attack, Perfect run'), tx('3 lives before a place is lost; the whole deck in 3 minutes; or not one wrong guess.')),
  'beat-the-deck.daily': local('beat-the-deck', tx('Daily and weekly challenges'), tx('The same cards for everyone today, or this week.')),
  'beat-the-deck.challenges': local('beat-the-deck', tx('Challenges'), tx('Your own order of the cards and setup: save it, share it, everyone plays the same deck.')),
  'beat-the-deck.stats': local('beat-the-deck', tx('Personal records'), tx('Win rate, best result, winning streaks.')),
  'accordion.rules': local('accordion', tx('Rule sets'), tx('Only the same rank, only the same suit, or moves up to five piles back.')),
  'accordion.difficulty': local('accordion', tx('Difficulty'), tx('A deck of 52, 40 or 32 cards, cards dealt at the start, and easy, normal or hard moves.')),
  'accordion.undo': local('accordion', tx('Undo and history'), tx('Take moves back, and see every move you made.')),
  'accordion.daily': local('accordion', tx('Daily and weekly challenges'), tx('The same cards for everyone today, or this week.')),
  'accordion.challenges': local('accordion', tx('Challenges'), tx('Your own order of the cards: save it, share it, everyone plays the same deal.')),
  'mega-ttt.modes': local('mega-ttt', tx('Blitz, Best of, Ultimate'), tx('A clock on every move, best of 3 or 5, and the Ultimate Challenge: drawn boards count for both.')),
  'mega-ttt.board': local('mega-ttt', tx('Board settings'), tx('How a game is won: three boards in a row, the most boards, or a line and else the most boards.')),
  'mega-ttt.tournament': local('mega-ttt', tx('Tournament'), tx('3, 5 or 7 games: a point per game won, the most points win.')),
  'mega-ttt.challenges': local('mega-ttt', tx('Start positions'), tx('Set marks on the board before the game: save the position, share it, play it.')),
  'cosmetics.ttt': { ...local('collection', tx('Board designs'), tx('Neon, wood, minimal or dark boards with their own marks. Only the look changes, never the game.')), preview: true },
  'spellbound.teams': local('spellbound', tx('Team mode'), tx('Two teams, partners sitting across: a team scores its bids and tricks together.')),
  'spellbound.match': local('spellbound', tx('Match settings'), tx('How many rounds, and how many cards each round: one more each round, one fewer, or always the same.')),
  'spellbound.tournament': local('spellbound', tx('Tournament'), tx('3, 5 or 7 matches: who wins the most matches wins the tournament.')),
  'cosmetics.fantasy': { ...local('collection', tx('Fantasy cards'), tx('Dark Magic, Elemental or Medieval cards and tables for Spellbound. Only the look changes, never the game.')), preview: true },
  'vierer.scoring': local('vierer', tx('Points of your own'), tx('What Queens, the King of clubs, tricks and the Jacks round are worth.')),
  'vierer.sets': local('vierer', tx('Hardcore and Strategic'), tx('Hardcore: every trick is played and the last one costs 20. Strategic: sitting out in the Jacks round costs 5.')),
  'vierer.flow': local('vierer', tx('Your own round sequence'), tx('Which rounds, in which order, how often: each one dealt fresh, every point adding up.')),
  'vierer.teams': local('vierer', tx('2 v 2 teams'), tx('Partners sit across; the lower team total wins.')),
  'vierer.tournament': local('vierer', tx('Tournament'), tx('3, 5 or 7 games: the scores add up, the lowest total wins.')),
  'pub-quiz.all': local('pub-quiz', tx('Every category and question type'), tx('Science, Food & drink, Gaming and every other category; True or false, Estimate, Connections and every other question type; the hard levels.')),
  'pub-quiz.editor': local('pub-quiz', tx('Your own questions'), tx('Write questions with their answers, a category and a level. Change or delete them any time.')),
  'pub-quiz.packs': local('pub-quiz', tx('Quiz packs'), tx('More questions to play, pack by pack: Couples, Party & Pop Culture.')),
  'pub-quiz.settings': local('pub-quiz', tx('Advanced settings'), tx('Points for a right answer, a penalty for a wrong one, the time per question.')),
  'pub-quiz.modes': local('pub-quiz', tx('Sudden Death, Speed, Wager, Survival'), tx('Out at the first wrong answer; a clock on every question; stake 1 to 3 points on your buzz; 3 lives.')),
  'pub-quiz.presets': local('pub-quiz', tx('Saved quizzes'), tx('Save your categories, types, levels, settings and questions as a quiz; share it with a code.')),
  'cosmetics.race': { ...local('collection', tx('Race looks'), tx('Horses, race cars or dogs in the lanes; turf, circuit or dog-park tracks; commentators with their own moves and finish. Only the look changes, never the game.')), preview: true },
  'cosmetics.quiz': { ...local('collection', tx('Quiz designs'), tx('Neon, retro or gold for the quizmaster and the buzzers. Only the look changes, never the game.')), preview: true },
  'cosmetics.reveal': { ...local('collection', tx('Card reveals'), tx('Spin, drop or zoom: how a drawn card shows itself. Only the look changes, never the game.')), preview: true },
  'party.boards': local('party', tx('Your own boards'), tx('Make boards of your own in the editor, change and save them, and play them. Boards you saved before stay free to play.')),
  'party.board-packs': local('party', tx('Board packs'), tx('More boards to play: the Beach bar and the Ski hut, each with its own world.')),
  'party.pawns': local('party', tx('Pawn collection'), tx('Gold, Disco and all the figures, from the Unicorn to the Alien, as pawns.')),
  'party.settings': local('party', tx('Game settings'), tx('A short game, two dice or a small die, winning by reaching the finish, a 6 rolls again.')),
  'party.share': { ...local('party', tx('Share boards'), tx('Share your boards with a code, and play the boards your friends share.')), cloud: true, offline: false },
  'number-flip.challenges': local('number-flip', tx('Challenges'), tx('Make your own row of dice, save it, and share it: everyone plays the same rolls.')),
  'number-flip.advanced': local('number-flip', tx('Advanced match settings'), tx('Boxes from 1–6 to 1–12, any number of tournament rounds, how a tournament is won, and the time limit of Time attack.')),
  'number-flip.teams': local('number-flip', tx('2 v 2 teams'), tx('Four players in two teams: both boxes of a team add up, the lower team total wins.')),
  'number-flip.time-attack': local('number-flip', tx('Time attack'), tx('45 seconds for your whole box. Whatever is still open when time runs out counts.')),
  'cosmetics.box': {
    area: 'collection',
    name: tx('Premium box designs'),
    description: tx('Ebony, Cherry and Oak boxes for Number Flip. Only the look changes, never the game.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.dice': {
    area: 'collection',
    name: tx('Premium dice'),
    description: tx('Ruby, Jade and Midnight dice for the dice games, every number as easy to read as ever.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.party-world': {
    area: 'collection',
    name: tx('Party worlds'),
    description: tx('Neon night, Sunset and Forest worlds for every Party board. Only the look changes, never the game.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.table': {
    area: 'collection',
    name: tx('Premium tables'),
    description: tx('Green felt, red velvet, a wooden bar top or midnight blue under the dice, pigs and cards. Only the look changes, never the game.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.throw': {
    area: 'collection',
    name: tx('Throw characters'),
    description: tx('Throw cows, ducks or frogs instead of pigs in Schweinerei: same shape, same odds, only the look changes.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.card-backs': {
    area: 'collection',
    name: tx('Premium card backs'),
    description: tx('Neon, Velvet, Gold and Night sky backs for every card game. Only the look changes, never the game.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
} satisfies Record<string, Feature>;

export type FeatureId = keyof typeof FEATURES;

export const unlocked = (id: FeatureId, owned = getEntitlements()) => grants(owned, FEATURES[id].requires);

/** `fn` when the feature is unlocked; else a function that opens the paywall for it. */
export function gated<A extends unknown[]>(id: FeatureId, fn: (...a: A) => void, owned = getEntitlements()): (...a: A) => void {
  return unlocked(id, owned) ? fn : () => openPaywall(id);
}

/** The feature's state for a screen, kept current when a purchase lands. */
export function useFeature(id: FeatureId) {
  const owned = useEntitlements();
  return { unlocked: unlocked(id, owned), gate: <A extends unknown[]>(fn: (...a: A) => void) => gated(id, fn, owned) };
}
