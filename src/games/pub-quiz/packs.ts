import type { Row } from './questions';

/** Premium quiz packs (master spec 6.27): new questions, appended after all the others so every older question keeps its number. */
export const PACK_ROWS: Row[] = [
  // Couples
  ['couples', 1, 'An welchem Tag feiert man in vielen Ländern den Valentinstag?', 'Am 14. Februar', 'On which day is Valentine’s Day celebrated in many countries?', 'February 14th'],
  ['couples', 1, 'Wie nennt man den 25. Hochzeitstag?', 'Silberhochzeit', 'What is the 25th wedding anniversary called?', 'Silver anniversary'],
  ['couples', 1, 'Wie heißt das berühmteste Liebespaar von Shakespeare?', 'Romeo und Julia', 'Who are Shakespeare’s most famous lovers?', 'Romeo and Juliet'],
  ['couples', 2, 'Wie nennt man den 50. Hochzeitstag?', 'Goldene Hochzeit', 'What is the 50th wedding anniversary called?', 'Golden anniversary'],
  ['couples', 2, 'Welcher römische Gott schießt Liebespfeile?', 'Amor', 'Which Roman god shoots arrows of love?', 'Cupid'],
  ['couples', 2, 'In welcher Stadt hängen Paare Liebesschlösser an die Hohenzollernbrücke?', 'Köln', 'In which city do couples hang love locks on the Hohenzollern Bridge?', 'Cologne'],
  ['couples', 3, 'Welches Paar spielte in „Dirty Dancing“ die Hauptrollen?', 'Patrick Swayze und Jennifer Grey', 'Which pair starred in “Dirty Dancing”?', 'Patrick Swayze and Jennifer Grey'],
  ['couples', 3, 'Wie nennt man den 1. Hochzeitstag?', 'Papierhochzeit', 'What is the first wedding anniversary traditionally called?', 'Paper anniversary'],
  // Party & Pop Culture
  ['party', 1, 'Welches Getränk ist in einem klassischen Mojito neben Rum, Limette und Zucker?', 'Minze (und Soda)', 'Besides rum, lime and sugar, what is in a classic mojito?', 'Mint (and soda)'],
  ['party', 1, 'Wie heißt das Partyspiel, bei dem man nach der Musik auf einen freien Stuhl muss?', 'Reise nach Jerusalem', 'What is the party game where you grab a free chair when the music stops?', 'Musical chairs'],
  ['party', 1, 'Welche Farbe hat der Teppich bei den Oscars?', 'Rot', 'What colour is the carpet at the Oscars?', 'Red'],
  ['party', 2, 'Aus welchem Land kommt der Song „Macarena“?', 'Spanien', 'Which country does the song “Macarena” come from?', 'Spain'],
  ['party', 2, 'Wie heißt das Festival in der Wüste von Nevada mit dem brennenden Mann?', 'Burning Man', 'What is the Nevada desert festival with the burning man called?', 'Burning Man'],
  ['party', 2, 'Welcher Tanz kommt aus Brasilien und wird beim Karneval getanzt?', 'Samba', 'Which dance comes from Brazil and is danced at carnival?', 'Samba'],
  ['party', 3, 'In welchem Jahr kam „Gangnam Style“ heraus?', '2012', 'In which year did “Gangnam Style” come out?', '2012'],
  ['party', 3, 'Wie heißt die Stadt, in der das Oktoberfest gefeiert wird?', 'München', 'In which city is the Oktoberfest held?', 'Munich'],
];
