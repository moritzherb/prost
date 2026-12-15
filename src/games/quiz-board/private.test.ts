import { describe, expect, it } from 'vitest';
import { restoreHidden } from '../../net/shared';
import { boardForPlayer, buzz, cleanBoard, FULL, judge, newBoard, pick, reveal, showAnswer, validGuestBuzz } from './logic';

const players = ['a', 'b'].map((id) => ({ id, name: id, color: '#000' }));
const texts = (b: ReturnType<typeof newBoard>) => b.clues.flatMap((c) => [c.q.en, c.q.de, c.a.en, c.a.de]);

describe('Quiz Board: players get only what has been read out', () => {
  it('no clue and no answer before it is opened', () => {
    const b = newBoard(players);
    const sent = JSON.stringify(boardForPlayer(b));
    for (const s of texts(b)) expect(sent).not.toContain(JSON.stringify(s));
    expect(cleanBoard(boardForPlayer(b))).not.toBeNull();
  });

  it('the open clue as far as it was read out, same length; its answer only once shown', () => {
    let b = reveal(pick(newBoard(players), 7), FULL * 0.4);
    const c = b.clues[7];
    const v = boardForPlayer(b).clues[7];
    for (const l of ['en', 'de'] as const) {
      const n = Math.floor((c.q[l].length * b.open!.shown) / FULL);
      expect(v.q[l]).toHaveLength(c.q[l].length);
      expect(v.q[l].slice(0, n)).toBe(c.q[l].slice(0, n));
      expect(v.q[l].slice(n)).not.toContain(c.q[l].slice(n).trim().split(' ').at(-1));
      expect(v.a[l]).not.toBe(c.a[l]);
    }
    b = showAnswer(b);
    expect(boardForPlayer(b).clues[7]).toEqual(b.clues[7]);
    // Other clues stay masked.
    expect(boardForPlayer(b).clues[3].a).not.toEqual(b.clues[3].a);
  });

  it('a buzz made on what the player was sent is taken on the host', () => {
    const real = reveal(pick(newBoard(players), 2), FULL * 0.3);
    const sent = boardForPlayer(real);
    const next = restoreHidden(real, sent, buzz(sent, 'b')) as typeof real;
    expect(validGuestBuzz(real, next, 'b')).toBe(true);
    expect(next).toEqual(buzz(real, 'b'));
    // And the quizmaster's verdict works on it as before.
    expect(judge(next, 2, 'b', true).scores.b).toBe(real.clues[2].value);
  });
});
