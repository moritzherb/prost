import { tx } from '../../i18n';

/** For the Categories card, when nobody can think of one. Only ever suggested: nothing is set. */
export const CATEGORY_IDEAS = [
  tx('Car brands'),
  tx('Beer brands'),
  tx('Cocktails'),
  tx('Football clubs'),
  tx('Capital cities'),
  tx('Countries in Europe'),
  tx('Fast food chains'),
  tx('Pizza toppings'),
  tx('Disney films'),
  tx('Harry Potter characters'),
  tx('Pokémon'),
  tx('Board games'),
  tx('Video game consoles'),
  tx('Dog breeds'),
  tx('Animals in the zoo'),
  tx('Fruits'),
  tx('Vegetables'),
  tx('Cheeses'),
  tx('Sports with a ball'),
  tx('Olympic sports'),
  tx('Musical instruments'),
  tx('Rappers'),
  tx('Boy bands and girl bands'),
  tx('TV series'),
  tx('Superheroes'),
  tx('Things in a kitchen'),
  tx('Things you find at a party'),
  tx('Clothing brands'),
  tx('Apps on your phone'),
  tx('Card games'),
  tx('Words that rhyme with drink'),
  tx('Things that are yellow'),
] as const;

/** For the Jack, when the drawer has no rule in mind: put in the empty field, never over what was typed. */
export const RULE_IDEAS = [
  tx('No first names'),
  tx('No pointing'),
  tx('No swearing'),
  tx('Drink with your other hand'),
  tx('Say “cheers” before every sip'),
  tx('No saying “drink”'),
  tx('Thumb on the table when you’re done talking'),
  tx('Talk in a pirate voice'),
  tx('Say “please” before every sentence'),
  tx('No phones on the table'),
  tx('Salute the King before you draw'),
  tx('Speak only in questions'),
  tx('No laughing at your own jokes'),
  tx('Whoever says “yes” or “no” drinks'),
  tx('Touch your nose before you draw'),
  tx('Call each other by your last name'),
] as const;

/** Another idea from the list, never the one just shown. */
export function nextIdea<T>(list: readonly T[], current?: T, random = Math.random): T {
  const rest = current === undefined ? list : list.filter((x) => x !== current);
  return rest[Math.floor(random() * rest.length)] ?? list[0];
}
