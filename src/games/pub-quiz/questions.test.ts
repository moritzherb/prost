import { describe, expect, it } from 'vitest';
import { QUESTIONS, type Question } from './questions';

const LANGS = ['en', 'de'] as const;
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const of = (topic: Question['topic']) => QUESTIONS.filter((q) => q.topic === topic);

describe('the quiz questions', () => {
  it('have a question and an answer in both languages', () => {
    for (const { q, a, level } of QUESTIONS) {
      for (const s of [q.en, q.de, a.en, a.de]) expect(s).toMatch(/^\S(.*\S)?$/);
      expect([1, 2, 3, 4]).toContain(level);
    }
  });

  it('ask nothing twice', () => {
    for (const l of LANGS) {
      const texts = QUESTIONS.map((x) => plain(x.q[l]));
      expect(texts.filter((x, i) => texts.indexOf(x) !== i)).toEqual([]);
    }
  });

  it('have the same answer in both languages where it’s true or false, or A, B or C', () => {
    for (const { a } of of('truefalse')) expect([a.en.match(/^(True|False)\b/)?.[1], a.de.match(/^(Wahr|Falsch)\b/)?.[1]]).toEqual(a.en.startsWith('True') ? ['True', 'Wahr'] : ['False', 'Falsch']);
    for (const { q, a } of of('lie')) {
      expect(a.en.match(/^([ABC]) is the lie/)?.[1]).toBe(a.de.match(/^([ABC]) ist gelogen/)?.[1]);
      for (const l of LANGS) expect(q[l]).toMatch(/A\) .* B\) .* C\) /);
    }
  });

  it('don’t contradict themselves or each other', () => {
    // Another question says “almost only in the southern hemisphere”: the Galápagos penguins live on the equator.
    const penguins = of('lie').find((x) => x.q.en.includes('penguins:'))!;
    expect(penguins.q.en).not.toContain('only live in the southern');
    expect(penguins.q.de).not.toContain('leben nur auf der Südhalbkugel');
    // Rounded would be 42, the answer has the exact length.
    const marathon = QUESTIONS.find((x) => x.a.en === '42.195 km')!;
    expect(marathon.q.de).not.toContain('gerundet');
  });
});
