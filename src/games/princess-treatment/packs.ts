import { tx } from '../../i18n';
import { CLASSIC, type Pack } from '../../premium/deck';
import { TREATMENTS } from './cards';

/** The game's packs: the classic cards (free) and the Premium packs (master spec 6.15–6.17). */
export const PACKS: Pack[] = [
  { id: CLASSIC, name: tx('Classic'), cards: TREATMENTS, free: true },
  {
    id: 'dating',
    name: tx('Dating'),
    cards: [
      tx('Booking a table at your favourite place'),
      tx('Picking you up instead of meeting there'),
      tx('Remembering what you said on the first date'),
      tx('Texting good night'),
      tx('Bringing a small gift to the second date'),
      tx('Planning the date around your favourite film'),
      tx('Asking you out properly, not just “wanna hang?”'),
      tx('Turning up on time'),
    ],
  },
  {
    id: 'relationships',
    name: tx('Relationships'),
    cards: [
      tx('Doing your share of the washing up'),
      tx('Remembering your anniversary'),
      tx('Taking care of you when you’re ill'),
      tx('Getting along with your family'),
      tx('Making room for your things in the flat'),
      tx('Asking before making plans for both of you'),
      tx('Handwritten notes in your bag'),
      tx('Saying “I love you” first'),
    ],
  },
  {
    id: 'luxury',
    name: tx('Luxury'),
    cards: [
      tx('A weekend in Paris as a surprise'),
      tx('A spa day, all paid'),
      tx('A designer bag for your birthday'),
      tx('Flying business class together'),
      tx('A private chef for one evening'),
      tx('Front row tickets for your favourite band'),
      tx('A hotel room with a view of the sea'),
      tx('A hundred roses at the door'),
    ],
  },
  {
    id: 'funny',
    name: tx('Funny'),
    cards: [
      tx('Letting you win at board games'),
      tx('Laughing at all your bad jokes'),
      tx('Doing a dance when you come home'),
      tx('Naming a pet after you'),
      tx('Wearing the ugly jumper you knitted'),
      tx('Singing your favourite song badly, on purpose'),
      tx('Learning your favourite TikTok dance'),
      tx('Getting your name on a cake'),
    ],
  },
  {
    id: 'toxic-traits',
    name: tx('Toxic Traits'),
    cards: [
      tx('Not being jealous when you go out'),
      tx('Letting you choose the music in the car'),
      tx('Not reading your messages'),
      tx('Admitting they were wrong'),
      tx('Not sulking after losing a game'),
      tx('Saying sorry without a “but”'),
      tx('Not bringing up old fights'),
      tx('Letting you have the last word'),
    ],
  },
  {
    id: 'couples',
    name: tx('Couples'),
    cards: [
      tx('Planning a date night every week'),
      tx('Making a photo book of your year'),
      tx('Learning to cook your mum’s recipe'),
      tx('Massaging your feet after work'),
      tx('Writing you a love letter'),
      tx('Remembering the date you met'),
      tx('Getting up first with the baby'),
      tx('Taking the bins out without being asked'),
    ],
  },
];
