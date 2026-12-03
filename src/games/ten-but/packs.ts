import { tx } from '../../i18n';
import { CLASSIC, type Pack } from '../../premium/deck';
import { FLAWS } from './cards';

/** The game's packs: the classic cards (free) and the Premium packs (master spec 6.15–6.17). */
export const PACKS: Pack[] = [
  { id: CLASSIC, name: tx('Classic'), cards: FLAWS, free: true },
  {
    id: 'dating',
    name: tx('Dating'),
    cards: [
      tx('brings their mum to the first date'),
      tx('rates every date out of 10, out loud'),
      tx('only meets at the same kebab shop'),
      tx('shows you their ex’s profile first'),
      tx('splits the bill down to the cent'),
      tx('texts “k” to everything'),
      tx('asks for your star sign before your name'),
      tx('has a 40-slide presentation about themselves'),
    ],
  },
  {
    id: 'relationships',
    name: tx('Relationships'),
    cards: [
      tx('never shares their fries'),
      tx('steals the whole blanket every night'),
      tx('wants to move in after two weeks'),
      tx('keeps a list of every argument'),
      tx('only plans holidays to their parents’ place'),
      tx('needs three alarms and still oversleeps'),
      tx('watches the next episode without you'),
      tx('still has a drawer full of their ex’s stuff'),
    ],
  },
  {
    id: 'red-flags',
    name: tx('Red Flags'),
    cards: [
      tx('checks your phone when you sleep'),
      tx('is rude to waiters'),
      tx('says all their exes are crazy'),
      tx('never asks you a single question'),
      tx('cancels plans five minutes before'),
      tx('has no friends of their own'),
      tx('never apologises, ever'),
      tx('lies about tiny things for no reason'),
    ],
  },
  {
    id: 'green-flags',
    name: tx('Green Flags'),
    cards: [
      tx('remembers everything you ever told them'),
      tx('is friends with all your friends'),
      tx('cooks for you every Sunday'),
      tx('says sorry first, every time'),
      tx('plans surprise trips'),
      tx('is lovely to your grandma'),
      tx('texts back right away'),
      tx('supports every hobby you pick up'),
    ],
  },
  {
    id: 'funny',
    name: tx('Funny'),
    cards: [
      tx('laughs like a seal'),
      tx('names every plant in the flat'),
      tx('talks to their car'),
      tx('only wears one colour, every day'),
      tx('dances in every supermarket'),
      tx('has a ringtone of their own voice'),
      tx('collects rubber ducks'),
      tx('ends every sentence with “yeehaw”'),
    ],
  },
  {
    id: 'toxic-traits',
    name: tx('Toxic Traits'),
    cards: [
      tx('always has to win, even at Uno'),
      tx('reads your messages and doesn’t answer for days'),
      tx('is jealous of your dog'),
      tx('turns every story into one about themselves'),
      tx('keeps score of who paid what'),
      tx('sulks for a day when they lose'),
      tx('never admits they got lost'),
      tx('posts your fights in their story'),
    ],
  },
  {
    id: 'couples',
    name: tx('Couples'),
    cards: [
      tx('wants matching outfits every weekend'),
      tx('calls you by a pet name in front of your boss'),
      tx('takes 200 photos of every meal'),
      tx('plans your wedding after the first date'),
      tx('shares one account for everything'),
      tx('has a couple’s podcast'),
      tx('wants to do everything together, even the dentist'),
      tx('celebrates your anniversary every month'),
    ],
  },
];
