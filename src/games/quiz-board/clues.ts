/*
 * Quiz Board clues: our own, written for this app (plain facts, no text taken from any show or
 * book). Each category has five clues, from 200 (easy) to 1000 (hard). A game puts a few categories
 * on the board, so 12 categories make 792 different boards. Only data here; the rules are in logic.ts.
 */

export interface Text {
  en: string;
  de: string;
}

export interface Category {
  id: string;
  name: Text;
  /** Five clues, 200 to 1000 in order. */
  clues: { q: Text; a: Text }[];
}

export const VALUES = [200, 400, 600, 800, 1000] as const;

export const CATEGORIES: Category[] = [
  {
    id: 'animals',
    name: { en: 'Animals', de: 'Tiere' },
    clues: [
      { q: { en: 'The largest land animal alive today.', de: 'Das größte heute lebende Landtier.' }, a: { en: 'The (African) elephant', de: 'Der (Afrikanische) Elefant' } },
      { q: { en: 'A black-and-white bird of the southern seas that cannot fly but swims superbly.', de: 'Ein schwarz-weißer Vogel der südlichen Meere, der nicht fliegen, aber hervorragend schwimmen kann.' }, a: { en: 'The penguin', de: 'Der Pinguin' } },
      { q: { en: 'The only mammals that can truly fly.', de: 'Die einzigen Säugetiere, die wirklich fliegen können.' }, a: { en: 'Bats', de: 'Fledermäuse' } },
      { q: { en: 'This sea animal has eight arms, three hearts and blue blood.', de: 'Dieses Meerestier hat acht Arme, drei Herzen und blaues Blut.' }, a: { en: 'The octopus', de: 'Der Krake (Oktopus)' } },
      { q: { en: 'An Australian mammal that lays eggs and has a bill like a duck.', de: 'Ein australisches Säugetier, das Eier legt und einen Schnabel wie eine Ente hat.' }, a: { en: 'The platypus', de: 'Das Schnabeltier' } },
    ],
  },
  {
    id: 'geography',
    name: { en: 'Geography', de: 'Erdkunde' },
    clues: [
      { q: { en: 'The capital city of Italy.', de: 'Die Hauptstadt Italiens.' }, a: { en: 'Rome', de: 'Rom' } },
      { q: { en: 'The great river that flows through the rainforest of Brazil into the Atlantic.', de: 'Der große Fluss, der durch den Regenwald Brasiliens in den Atlantik fließt.' }, a: { en: 'The Amazon', de: 'Der Amazonas' } },
      { q: { en: 'The country that passed China in 2023 as the one with the most people.', de: 'Das Land, das 2023 China als bevölkerungsreichstes Land überholt hat.' }, a: { en: 'India', de: 'Indien' } },
      { q: { en: 'The smallest country in the world by area.', de: 'Das flächenmäßig kleinste Land der Welt.' }, a: { en: 'Vatican City', de: 'Vatikanstadt' } },
      { q: { en: 'This country has three capital cities: Pretoria, Cape Town and Bloemfontein.', de: 'Dieses Land hat drei Hauptstädte: Pretoria, Kapstadt und Bloemfontein.' }, a: { en: 'South Africa', de: 'Südafrika' } },
    ],
  },
  {
    id: 'food',
    name: { en: 'Food & drink', de: 'Essen & Trinken' },
    clues: [
      { q: { en: 'Guacamole is made mainly from this fruit.', de: 'Guacamole wird hauptsächlich aus dieser Frucht gemacht.' }, a: { en: 'Avocado', de: 'Avocado' } },
      { q: { en: 'The country the rice dish paella comes from.', de: 'Das Land, aus dem das Reisgericht Paella stammt.' }, a: { en: 'Spain', de: 'Spanien' } },
      { q: { en: 'The costly spice made from the dried threads of a crocus flower.', de: 'Das teure Gewürz aus den getrockneten Fäden einer Krokusblüte.' }, a: { en: 'Saffron', de: 'Safran' } },
      { q: { en: 'Kimchi, spicy fermented cabbage, is the best-known side dish of this country.', de: 'Kimchi, scharf fermentierter Kohl, ist die bekannteste Beilage dieses Landes.' }, a: { en: 'Korea', de: 'Korea' } },
      { q: { en: 'The Italian name for dried, salted fish roe, grated over pasta.', de: 'Der italienische Name für getrockneten, gesalzenen Fischrogen, der über Pasta gerieben wird.' }, a: { en: 'Bottarga', de: 'Bottarga' } },
    ],
  },
  {
    id: 'science',
    name: { en: 'Science', de: 'Wissenschaft' },
    clues: [
      { q: { en: 'The temperature in degrees Celsius at which water boils at sea level.', de: 'Die Temperatur in Grad Celsius, bei der Wasser auf Meereshöhe kocht.' }, a: { en: '100 °C', de: '100 °C' } },
      { q: { en: 'The element with the chemical symbol O.', de: 'Das Element mit dem chemischen Zeichen O.' }, a: { en: 'Oxygen', de: 'Sauerstoff' } },
      { q: { en: 'The hardest natural material on Earth.', de: 'Das härteste natürliche Material der Erde.' }, a: { en: 'Diamond', de: 'Diamant' } },
      { q: { en: 'The tiny particle with a negative charge that moves around the nucleus of an atom.', de: 'Das winzige, negativ geladene Teilchen, das sich um den Atomkern bewegt.' }, a: { en: 'The electron', de: 'Das Elektron' } },
      { q: { en: 'The gas that makes up about 78 percent of the air we breathe.', de: 'Das Gas, das etwa 78 Prozent der Luft ausmacht, die wir atmen.' }, a: { en: 'Nitrogen', de: 'Stickstoff' } },
    ],
  },
  {
    id: 'history',
    name: { en: 'History', de: 'Geschichte' },
    clues: [
      { q: { en: 'The year the Berlin Wall fell.', de: 'Das Jahr, in dem die Berliner Mauer fiel.' }, a: { en: '1989', de: '1989' } },
      { q: { en: 'The ancient people who built the pyramids of Giza.', de: 'Das Volk der Antike, das die Pyramiden von Gizeh baute.' }, a: { en: 'The (ancient) Egyptians', de: 'Die (alten) Ägypter' } },
      { q: { en: 'The first person to walk on the Moon, in 1969.', de: 'Der erste Mensch, der 1969 den Mond betrat.' }, a: { en: 'Neil Armstrong', de: 'Neil Armstrong' } },
      { q: { en: 'The passenger ship that sank on its first voyage in April 1912.', de: 'Das Passagierschiff, das im April 1912 auf seiner ersten Fahrt sank.' }, a: { en: 'The Titanic', de: 'Die Titanic' } },
      { q: { en: 'This queen of France, wife of Louis XVI, was executed in 1793.', de: 'Diese Königin von Frankreich, Ehefrau Ludwigs XVI., wurde 1793 hingerichtet.' }, a: { en: 'Marie Antoinette', de: 'Marie Antoinette' } },
    ],
  },
  {
    id: 'sports',
    name: { en: 'Sports', de: 'Sport' },
    clues: [
      { q: { en: 'The number of players each football (soccer) team has on the pitch.', de: 'Die Zahl der Spieler, die jede Fußballmannschaft auf dem Platz hat.' }, a: { en: '11', de: '11' } },
      { q: { en: 'The number of rings in the Olympic symbol.', de: 'Die Zahl der Ringe im olympischen Symbol.' }, a: { en: '5', de: '5' } },
      { q: { en: 'The city that hosted the Summer Olympics in 2024.', de: 'Die Stadt, in der 2024 die Olympischen Sommerspiele stattfanden.' }, a: { en: 'Paris', de: 'Paris' } },
      { q: { en: 'The length of a marathon in kilometres, to one decimal place.', de: 'Die Länge eines Marathons in Kilometern, auf eine Nachkommastelle.' }, a: { en: '42.2 km', de: '42,2 km' } },
      { q: { en: 'In golf, the name for a hole played in two strokes under par.', de: 'Im Golf der Name für ein Loch, das zwei Schläge unter Par gespielt wird.' }, a: { en: 'Eagle', de: 'Eagle' } },
    ],
  },
  {
    id: 'music',
    name: { en: 'Music', de: 'Musik' },
    clues: [
      { q: { en: 'The number of strings on a standard guitar.', de: 'Die Zahl der Saiten einer normalen Gitarre.' }, a: { en: '6', de: '6' } },
      { q: { en: 'The composer whose Ninth Symphony ends with the "Ode to Joy".', de: 'Der Komponist, dessen Neunte Sinfonie mit der „Ode an die Freude“ endet.' }, a: { en: 'Ludwig van Beethoven', de: 'Ludwig van Beethoven' } },
      { q: { en: 'The number of keys on a standard piano.', de: 'Die Zahl der Tasten eines normalen Klaviers.' }, a: { en: '88', de: '88' } },
      { q: { en: 'The large drums, tuned by pedals, that a timpanist plays.', de: 'Die großen, mit Pedalen gestimmten Trommeln, die ein Paukist spielt.' }, a: { en: 'Kettledrums (timpani)', de: 'Pauken' } },
      { q: { en: 'The Italian word on sheet music for "gradually getting louder".', de: 'Das italienische Wort in Noten für „allmählich lauter werden“.' }, a: { en: 'Crescendo', de: 'Crescendo' } },
    ],
  },
  {
    id: 'space',
    name: { en: 'Space', de: 'Weltall' },
    clues: [
      { q: { en: 'The planet closest to the Sun.', de: 'Der Planet, der der Sonne am nächsten ist.' }, a: { en: 'Mercury', de: 'Merkur' } },
      { q: { en: 'The largest planet in our solar system.', de: 'Der größte Planet unseres Sonnensystems.' }, a: { en: 'Jupiter', de: 'Jupiter' } },
      { q: { en: 'The name of the galaxy we live in.', de: 'Der Name der Galaxie, in der wir leben.' }, a: { en: 'The Milky Way', de: 'Die Milchstraße' } },
      { q: { en: 'About how many minutes sunlight takes to reach the Earth.', de: 'Ungefähr wie viele Minuten das Sonnenlicht bis zur Erde braucht.' }, a: { en: 'About 8 minutes', de: 'Etwa 8 Minuten' } },
      { q: { en: 'The planet whose day (one turn on its axis) lasts longer than its year.', de: 'Der Planet, dessen Tag (eine Drehung um sich selbst) länger dauert als sein Jahr.' }, a: { en: 'Venus', de: 'Venus' } },
    ],
  },
  {
    id: 'numbers',
    name: { en: 'Numbers', de: 'Zahlen' },
    clues: [
      { q: { en: 'The number of sides of a hexagon.', de: 'Die Zahl der Seiten eines Sechsecks.' }, a: { en: '6', de: '6' } },
      { q: { en: 'The number the Roman numeral L stands for.', de: 'Die Zahl, für die die römische Ziffer L steht.' }, a: { en: '50', de: '50' } },
      { q: { en: 'The square root of 144.', de: 'Die Quadratwurzel aus 144.' }, a: { en: '12', de: '12' } },
      { q: { en: 'The number of minutes in one day.', de: 'Die Zahl der Minuten eines Tages.' }, a: { en: '1440', de: '1440' } },
      { q: { en: 'The first three digits of pi after the decimal point.', de: 'Die ersten drei Nachkommastellen der Kreiszahl Pi.' }, a: { en: '141 (3.141…)', de: '141 (3,141 …)' } },
    ],
  },
  {
    id: 'inventions',
    name: { en: 'Inventions', de: 'Erfindungen' },
    clues: [
      { q: { en: 'Alexander Graham Bell patented this device in 1876.', de: 'Alexander Graham Bell ließ sich dieses Gerät 1876 patentieren.' }, a: { en: 'The telephone', de: 'Das Telefon' } },
      { q: { en: 'The man from Mainz who printed books with movable metal type around 1450.', de: 'Der Mann aus Mainz, der um 1450 Bücher mit beweglichen Metalllettern druckte.' }, a: { en: 'Johannes Gutenberg', de: 'Johannes Gutenberg' } },
      { q: { en: 'The two brothers who made the first powered aeroplane flight in 1903.', de: 'Die beiden Brüder, die 1903 den ersten Motorflug machten.' }, a: { en: 'The Wright brothers', de: 'Die Brüder Wright' } },
      { q: { en: 'The Scottish scientist who discovered penicillin in 1928.', de: 'Der schottische Forscher, der 1928 das Penicillin entdeckte.' }, a: { en: 'Alexander Fleming', de: 'Alexander Fleming' } },
      { q: { en: 'The country where paper was invented, about 2000 years ago.', de: 'Das Land, in dem vor etwa 2000 Jahren das Papier erfunden wurde.' }, a: { en: 'China', de: 'China' } },
    ],
  },
  {
    id: 'body',
    name: { en: 'The body', de: 'Der Körper' },
    clues: [
      { q: { en: 'The organ that pumps blood through the body.', de: 'Das Organ, das Blut durch den Körper pumpt.' }, a: { en: 'The heart', de: 'Das Herz' } },
      { q: { en: 'The largest organ of the human body.', de: 'Das größte Organ des menschlichen Körpers.' }, a: { en: 'The skin', de: 'Die Haut' } },
      { q: { en: 'The number of bones in an adult human body.', de: 'Die Zahl der Knochen im Körper eines Erwachsenen.' }, a: { en: '206', de: '206' } },
      { q: { en: 'The smallest bone of the body sits in this part of it.', de: 'Der kleinste Knochen des Körpers sitzt in diesem Körperteil.' }, a: { en: 'The ear', de: 'Im Ohr' } },
      { q: { en: 'The blood group that can be given to almost anyone: the universal donor for red blood cells.', de: 'Die Blutgruppe, die fast jeder bekommen kann: der Universalspender für rote Blutkörperchen.' }, a: { en: 'O negative', de: '0 negativ' } },
    ],
  },
  {
    id: 'nature',
    name: { en: 'Nature', de: 'Natur' },
    clues: [
      { q: { en: 'The fast-growing giant grass that pandas eat.', de: 'Das schnell wachsende Riesengras, das Pandas fressen.' }, a: { en: 'Bamboo', de: 'Bambus' } },
      { q: { en: 'The process in which plants turn sunlight, water and carbon dioxide into sugar.', de: 'Der Vorgang, bei dem Pflanzen aus Sonnenlicht, Wasser und Kohlendioxid Zucker machen.' }, a: { en: 'Photosynthesis', de: 'Fotosynthese' } },
      { q: { en: 'The highest mountain on Earth above sea level.', de: 'Der höchste Berg der Erde über dem Meeresspiegel.' }, a: { en: 'Mount Everest', de: 'Der Mount Everest' } },
      { q: { en: 'The largest coral reef system in the world, off the coast of Australia.', de: 'Das größte Korallenriff der Welt, vor der Küste Australiens.' }, a: { en: 'The Great Barrier Reef', de: 'Das Great Barrier Reef' } },
      { q: { en: 'Counting cold deserts too, the largest desert on Earth.', de: 'Wenn Kältewüsten mitzählen, die größte Wüste der Erde.' }, a: { en: 'Antarctica', de: 'Die Antarktis' } },
    ],
  },
];
