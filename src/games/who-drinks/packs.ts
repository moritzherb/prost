import { tx } from '../../i18n';
import { CLASSIC, type Pack } from '../../premium/deck';
import { FATES } from './fates';

/** The game's packs: the classic cards (free) and the Premium packs (master spec 6.15–6.17). */
export const PACKS: Pack[] = [
  // The classic fates are the wheel's own (fates.ts): this pack stands for them.
  { id: CLASSIC, name: tx('Classic'), cards: [], free: true, count: FATES.length },
  {
    id: 'party',
    name: tx('Party'),
    cards: [
      tx('Start a group dance. Everyone joins for 10 seconds.'),
      tx('Pick the next song. No complaints allowed.'),
      tx('Give a short speech about the person on your left.'),
      tx('Do your best party trick.'),
      tx('Swap seats with anyone you like.'),
      tx('Start a chant. Everyone has to join in.'),
      tx('Air guitar solo, 15 seconds.'),
      tx('High five everyone at the table.'),
    ],
  },
  {
    id: 'funny',
    name: tx('Funny'),
    cards: [
      tx('Talk like a pirate until the next spin.'),
      tx('Tell your worst joke. Nobody may laugh.'),
      tx('Do an impression of a famous person.'),
      tx('Speak only in questions until the next spin.'),
      tx('Make the weirdest face you can. Everyone votes.'),
      tx('Describe your day as a nature documentary.'),
      tx('Walk like a model to the door and back.'),
      tx('Sing your answer to the next question someone asks.'),
    ],
  },
  {
    id: 'dares',
    name: tx('Dares'),
    cards: [
      tx('Let the group write your next status.'),
      tx('Do 10 push-ups or 20 squats.'),
      tx('Call a friend and sing happy birthday.'),
      tx('Let someone draw on your hand.'),
      tx('Hold a plank until the next spin.'),
      tx('Show the last thing you searched for.'),
      tx('Speak in a whisper until the next spin.'),
      tx('Let the person on your right do your hair.'),
    ],
  },
  {
    id: 'couples',
    name: tx('Couples'),
    cards: [
      tx('Tell the story of how you met someone here.'),
      tx('Give someone a compliment about their smile.'),
      tx('Name three things you love about the person on your left.'),
      tx('Slow dance with someone for 20 seconds.'),
      tx('Recreate your favourite photo of a couple here.'),
      tx('Describe your dream date in three words.'),
      tx('Hold hands with the person opposite until the next spin.'),
      tx('Tell everyone your first impression of someone here.'),
    ],
  },
  {
    id: 'brain',
    name: tx('Brain Games'),
    cards: [
      tx('Name ten countries in 20 seconds.'),
      tx('Spell your full name backwards.'),
      tx('Count down from 50 in sevens.'),
      tx('Name a fruit for every letter of your name.'),
      tx('Recite the alphabet backwards.'),
      tx('Name five capitals in 10 seconds.'),
      tx('Remember everyone’s favourite food. Repeat it at the next spin.'),
      tx('Make a word with the first letters of everyone’s names.'),
    ],
  },
];
