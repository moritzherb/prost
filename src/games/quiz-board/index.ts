import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const quizBoard: GameDefinition = {
  id: 'quiz-board',
  table: 'clean',
  name: tx('Quiz Board'),
  emoji: '🧩',
  tagline: tx('Pick a category, beat the buzzer.'),
  color: 'var(--c-lilac)',
  categories: ['party', 'teams'],
  minPlayers: 2,
  minutes: [20, 40],
  rules: [
    tx('Choose how many categories the board has, and which. Each has five clues worth 200 to 1000 points.'),
    tx('The quizmaster opens a clue; it appears on the screen bit by bit.'),
    tx('Buzz any time, even while it is still being written. The first buzz pauses it and answers.'),
    tx('Right: you get the points and pick the next clue. Wrong: you lose them, and the others can buzz.'),
    tx('If nobody knows, the quizmaster shows the answer.'),
    tx('When the board is empty, the most points win.'),
  ],
  component: lazyGame(() => import('./QuizBoard')),
  online: lazyGame(() => import('./QuizBoard').then((m) => ({ default: m.QuizBoardOnline }))),
  phones: tx('One phone to ask, a buzzer for every player'),
};

export default quizBoard;
