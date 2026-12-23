import { tx } from '../../i18n';

/** What the bottle gives the one it stops on, in the Premium mode "Things to do". English; render with t(). */
export type PromptKind = 'question' | 'dare' | 'task';

export const KIND_NAME: Record<PromptKind, string> = {
  question: tx('Question'),
  dare: tx('Dare'),
  task: tx('Task'),
};

export const PROMPTS: { kind: PromptKind; text: string }[] = [
  { kind: 'question', text: tx('What was your most embarrassing moment at school?') },
  { kind: 'question', text: tx('Who in this room would you call at 3 a.m.?') },
  { kind: 'question', text: tx('What is the worst date you have ever been on?') },
  { kind: 'question', text: tx('What is something you have never told anyone here?') },
  { kind: 'question', text: tx('Which song do you secretly love?') },
  { kind: 'question', text: tx('What was your first crush’s name?') },
  { kind: 'question', text: tx('What is the last lie you told?') },
  { kind: 'question', text: tx('Which person here would survive longest on a desert island?') },
  { kind: 'question', text: tx('What is the strangest thing you have ever eaten?') },
  { kind: 'question', text: tx('If you could swap lives with someone here for a day, who would it be?') },
  { kind: 'question', text: tx('What is your most useless talent?') },
  { kind: 'question', text: tx('What is the pettiest thing you have ever done?') },
  { kind: 'dare', text: tx('Do your best impression of someone here until they guess it’s them.') },
  { kind: 'dare', text: tx('Let the group pick a word you have to work into every sentence for the next round.') },
  { kind: 'dare', text: tx('Speak in an accent until it’s your turn again.') },
  { kind: 'dare', text: tx('Show the last photo in your camera roll.') },
  { kind: 'dare', text: tx('Sing the chorus of a song the group picks.') },
  { kind: 'dare', text: tx('Do ten squats right now.') },
  { kind: 'dare', text: tx('Let the person to your left write your next status message.') },
  { kind: 'dare', text: tx('Tell a joke. If nobody laughs, spin again.') },
  { kind: 'dare', text: tx('Talk like a sports commentator about what everyone is doing for one minute.') },
  { kind: 'dare', text: tx('Swap seats with the person the bottle points at next.') },
  { kind: 'task', text: tx('Give everyone in the room a compliment.') },
  { kind: 'task', text: tx('Name five things in this room that are blue, in ten seconds.') },
  { kind: 'task', text: tx('Pick someone to answer a question of your choice.') },
  { kind: 'task', text: tx('Make up a toast for the group and say it.') },
  { kind: 'task', text: tx('Keep a straight face while the others try to make you laugh for 30 seconds.') },
  { kind: 'task', text: tx('Tell the story of how you met the person on your right.') },
  { kind: 'task', text: tx('Choose the next song to play.') },
  { kind: 'task', text: tx('Name a country for every letter the group calls out, three in a row.') },
];
