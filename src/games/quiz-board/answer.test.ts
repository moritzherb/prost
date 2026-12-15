import { describe, expect, it } from 'vitest';
import { answerShown } from './QuizBoard';
import { buzz, newBoard, pick, revealAll, showAnswer } from './logic';

const players = [
  { id: 'a', name: 'Lena', color: '#ffd23f' },
  { id: 'b', name: 'Tom', color: '#6cb6ff' },
];

describe('Quiz Board: the quizmaster sees the answer before judging', () => {
  const open = revealAll(pick(newBoard(players as never), 0));

  it('on one phone, hides it while nobody has buzzed', () => {
    expect(answerShown(open.open!, true)).toBe(false);
  });

  it('on one phone, shows it as soon as someone buzzed, before Right or Wrong', () => {
    const b = buzz(open, 'b');
    expect(b.open!.buzz).toBe('b');
    expect(answerShown(b.open!, true)).toBe(true);
  });

  it('shows it once nobody knows, and always on the quizmaster’s own phone in a room', () => {
    expect(answerShown(showAnswer(open).open!, true)).toBe(true);
    expect(answerShown(open.open!, false)).toBe(true);
  });
});
