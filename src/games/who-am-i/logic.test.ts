import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import type { Seat } from '../hands/seats';
import { apply, MAX_NAME, viewFor, type Action, type State } from './logic';

const seats = (n: number): Seat[] => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, name: `P${i}`, avatar: '', color: '#fff' }));
const start = (n: number) => apply(null, { k: 'start', seats: seats(n) }, 'm0', true)!;
/** What seat `i` is called in these tests; no name contains another. */
const nameOf = (i: number) => `Figure<${i}>`;
const write = (s: State, i: number, name = nameOf(s.writesFor[i])) => apply(s, { k: 'write', name }, `m${i}`, false);
const everyoneWrote = (n: number) => Array.from({ length: n }, (_, i) => i).reduce((s, i) => write(s, i)!, start(n));

describe('writing', () => {
  it('everyone writes for exactly one other player, never for themselves', () => {
    for (let n = 2; n <= 12; n++) {
      for (let k = 0; k < 40; k++) {
        const { writesFor } = start(n);
        expect([...writesFor].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
        writesFor.forEach((to, i) => expect(to).not.toBe(i));
      }
    }
  });

  it('starts only from the host, with 2 to 12 players', () => {
    expect(apply(null, { k: 'start', seats: seats(3) }, 'm1', false)).toBeNull();
    expect(apply(null, { k: 'start', seats: seats(1) }, 'm0', true)).toBeNull();
    expect(apply(null, { k: 'start', seats: seats(13) }, 'm0', true)).toBeNull();
  });

  it('the names go out only once everybody has written', () => {
    let s = start(4);
    for (const i of [2, 0, 3]) {
      s = write(s, i)!;
      expect(s.phase).toBe('write');
    }
    expect(write(s, 1)!.phase).toBe('guess');
  });

  it('a name can be changed while someone else is still writing, not after', () => {
    let s = write(start(3), 0, 'Elvis')!;
    s = write(s, 0, 'Shrek')!;
    expect(s.names[s.writesFor[0]]).toBe('Shrek');
    expect(write(everyoneWrote(3), 0, 'Elvis')).toBeNull();
  });

  it('takes a tidy name only', () => {
    const s = start(3);
    const got = (name: unknown) => apply(s, { k: 'write', name } as Action, 'm0', false)?.names[s.writesFor[0]];
    expect(got('  Queen \n Elizabeth  ')).toBe('Queen Elizabeth');
    expect(got('x'.repeat(200))).toBe('x'.repeat(MAX_NAME));
    for (const bad of ['', '   ', 7, null, undefined, {}]) expect(got(bad)).toBeUndefined();
    expect(apply(s, { k: 'write', name: 'Elvis' }, 'stranger', false)).toBeNull();
  });
});

describe('guessing', () => {
  it('is over once everybody knows who they are', () => {
    let s = everyoneWrote(3);
    s = apply(s, { k: 'guessed' }, 'm1', false)!;
    s = apply(s, { k: 'guessed' }, 'm0', true)!;
    expect(s.phase).toBe('guess');
    expect(apply(s, { k: 'guessed' }, 'm2', false)!.phase).toBe('over');
  });

  it('only the host shows all names or starts again, and everyone writes anew', () => {
    const s = everyoneWrote(3);
    expect(apply(s, { k: 'show' }, 'm1', false)).toBeNull();
    expect(apply(start(3), { k: 'show' }, 'm0', true)).toBeNull();
    const over = apply(s, { k: 'show' }, 'm0', true)!;
    expect(over.phase).toBe('over');
    expect(apply(over, { k: 'again' }, 'm1', false)).toBeNull();
    expect(apply(over, { k: 'again' }, 'm0', true)).toMatchObject({ phase: 'write', names: [null, null, null], guessed: [false, false, false], seats: s.seats });
  });
});

/* The point of the game: a phone never gets the name of its own player, not even hidden in the data. */
describe('what each phone is sent', () => {
  const sent = (s: State, i: number) => JSON.stringify(viewFor(s, `m${i}`));

  it('while writing: nobody’s name but the one this phone wrote, and who is done', () => {
    const s = write(write(start(4), 0)!, 1)!;
    for (let i = 0; i < 4; i++) {
      const v = viewFor(s, `m${i}`)!;
      expect(v.wrote).toEqual([true, true, false, false]);
      expect(v.writesFor).toBe(s.writesFor[i]);
      expect(v.mine).toBe(i < 2 ? nameOf(s.writesFor[i]) : null);
      for (let k = 0; k < 4; k++) if (k !== s.writesFor[i]) expect(sent(s, i)).not.toContain(nameOf(k));
    }
  });

  it('then: everyone else’s name, never the own one, on the host’s phone neither', () => {
    const s = everyoneWrote(5);
    for (let i = 0; i < 5; i++) {
      expect(viewFor(s, `m${i}`)!.names).toEqual([0, 1, 2, 3, 4].map((k) => (k === i ? null : nameOf(k))));
      expect(sent(s, i)).not.toContain(nameOf(i));
    }
  });

  it('the own name only after guessing it, and only there; at the end all of them everywhere', () => {
    const s = apply(everyoneWrote(3), { k: 'guessed' }, 'm1', false)!;
    expect(viewFor(s, 'm1')!.names[1]).toBe(nameOf(1));
    expect(sent(s, 0)).not.toContain(nameOf(0));
    expect(sent(s, 2)).not.toContain(nameOf(2));
    expect(viewFor(s, 'm0')!.guessed).toEqual([false, true, false]);
    const over = apply(s, { k: 'show' }, 'm0', true)!;
    for (let i = 0; i < 3; i++) expect(viewFor(over, `m${i}`)!.names).toEqual([0, 1, 2].map(nameOf));
  });

  it('a phone that only watches writes nothing and sees the names once they are out', () => {
    expect(viewFor(start(3), 'x')).toMatchObject({ me: -1, writesFor: -1, mine: null, names: [null, null, null] });
    expect(viewFor(everyoneWrote(3), 'x')!.names).toEqual([0, 1, 2].map(nameOf));
    expect(viewFor(null, 'm0')).toBeNull();
  });

  it('garbage from another phone changes nothing', () => {
    const box = { s: everyoneWrote(3), v: 4 };
    for (const a of [null, 7, 'show', {}, { k: 'show' }, { k: 'again' }, { k: 'start', seats: seats(3) }, { k: 'write', name: 'Elvis' }]) expect(hostStep({ apply, viewFor }, box, a as Action, 'm1', false)).toBeNull();
  });
});
