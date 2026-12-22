import { describe, expect, it } from 'vitest';
import { restoreHidden } from '../../net/shared';
import { buzz, newQuiz, questionAt, quizForBuzzer, type Side } from './logic';
import { QUESTIONS, type Question } from './questions';

const sides: Side[] = ['a', 'b'].map((id) => ({ id, name: id, color: '#000', members: [id] }));
const own: Question = { topic: 'general', level: 1, q: { en: 'Our secret question?', de: 'Unsere Geheimfrage?' }, a: { en: 'Zanzibar-42', de: 'Sansibar-42' }, own: true, cat: 'Us' };
const keep = (x: Question) => x === own || x === QUESTIONS[0] || x === QUESTIONS[1];
const start = () => newQuiz(sides, [1, 2, 3], 0, [...QUESTIONS, own], keep, undefined, [own]);

describe('Pub Quiz: buzzers get no question and no answer', () => {
  it('the deck only as stand-ins, the group’s own questions not at all', () => {
    const q = start();
    expect(q.extra).toHaveLength(1);
    expect(q.deck).toHaveLength(3);
    const v = quizForBuzzer(q);
    expect(v.deck).toHaveLength(q.deck.length);
    expect(v.deck.every((i) => i < 0)).toBe(true);
    const sent = JSON.stringify(v);
    expect(sent).not.toContain('Zanzibar');
    expect(sent).not.toContain('secret');
    // Nothing that names a dealt question either.
    for (let at = 0; at < q.deck.length; at++) expect(sent).not.toContain(JSON.stringify(questionAt(q, at).a.en));
  });

  it('a buzz made on what the buzzer was sent comes back whole on the host', () => {
    const q = start();
    const sent = quizForBuzzer(q);
    const next = restoreHidden(q, sent, buzz(sent, 'b')) as typeof q;
    expect(next).toEqual(buzz(q, 'b'));
    expect(next.deck).toEqual(q.deck);
    expect(next.extra).toEqual(q.extra);
  });
});
