import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { setDevEntitlements } from '../../premium/store';
import { AppProvider } from '../../state/AppState';
import type { Pose } from './logic';
import Schweinerei from './Schweinerei';
import pigs from './index';

const players = ['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
const land = vi.hoisted(() => ({ pigs: ['back', 'side'] as string[] }));
vi.mock('./logic', async (original) => {
  const real = await original<typeof import('./logic')>();
  return { ...real, throwPigs: () => real.score(land.pigs[0] as Pose, land.pigs[1] as Pose) };
});

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  setDevEntitlements([]);
  vi.useRealTimers();
});

const start = async () => {
  const s = await show(
    <AppProvider>
      <Schweinerei players={players as never} exit={() => {}} />
    </AppProvider>,
  );
  s.tap('Let’s go');
  const pigs = () => s.box.querySelector('.sw-spot')!;
  return {
    ...s,
    /** Swings the pigs up and lets go (or the phone takes the touch away). */
    async swing(end = 'pointerup') {
      fire(pigs(), 'pointerdown', { pointerId: 1, clientX: 170, clientY: 340 });
      await s.wait(30);
      fire(pigs(), 'pointermove', { pointerId: 1, clientX: 170, clientY: 280 });
      await s.wait(30);
      fire(pigs(), 'pointermove', { pointerId: 1, clientX: 170, clientY: 200 });
      fire(pigs(), end, { pointerId: 1, clientX: 170, clientY: 200 });
      await s.wait(2000);
    },
    async putDown() {
      fire(pigs(), 'pointerdown', { pointerId: 1, clientX: 170, clientY: 340 });
      await s.wait(200);
      fire(pigs(), 'pointerup', { pointerId: 1, clientX: 170, clientY: 340 });
      await s.wait(50);
    },
    turnPoints: () => s.box.querySelector('.mx-claim-value')!.textContent,
  };
};

describe('Pigs', () => {
  it('a swing throws the pigs and what they score adds up', async () => {
    const s = await start();
    await s.swing();
    expect(s.turnPoints()).toBe('+5');
    await s.close();
  });

  it('risk mode: the result says the points the throw really brought', async () => {
    setDevEntitlements(['premium']);
    phone.set('prost:schweinerei-rules', JSON.stringify({ risk: true }));
    const s = await start();
    await s.swing();
    expect(s.turnPoints()).toBe('+10');
    expect(s.box.querySelector('.sw-result-sub')!.textContent).toBe('+10');
    await s.close();
  });

  it('“That wasn’t a throw” is for the one who put the pigs down, not for the next player', async () => {
    const s = await start();
    await s.swing();
    await s.putDown();
    expect(s.text()).toContain('That wasn’t a throw');
    s.tap(/Into the pen/);
    await s.wait(50);
    expect(s.text()).not.toContain('That wasn’t a throw');
    await s.close();
  });

  it('a touch the phone takes away (a call, a system swipe) is no throw', async () => {
    const s = await start();
    await s.swing('pointercancel');
    expect(s.turnPoints()).toBe('+0');
    expect(s.box.querySelector('.sw-result')).toBeNull();
    await s.close();
  });

  it('always the full table: no clean-table switch, and the round after a colon', async () => {
    expect(pigs.table).toBe('full');
    const s = await start();
    expect(s.box.querySelector('.bd-player-sub')!.textContent).toBe('your turn: Round 1 of 10');
    await s.close();
  });

  it('points put in the pen: the snout lies over the whole score, not only the face', async () => {
    const s = await start();
    await s.swing();
    s.tap(/Into the pen/);
    expect(s.box.querySelectorAll('.sw-score').some((c) => c === s.box.querySelector('.sw-sniff')!.parentNode)).toBe(true);
    await s.close();
  });
});

describe('Pigs with dice', () => {
  /** What the next throws show: Math.random picks the face. */
  const faces = (face: number) => vi.spyOn(Math, 'random').mockReturnValue((face - 0.5) / 6);
  afterEach(() => vi.restoreAllMocks());
  const startDice = async () => {
    phone.set('prost:schweinerei:setup', JSON.stringify({ mode: 'dice', dice: 1 }));
    const s = await show(
      <AppProvider>
        <Schweinerei players={players as never} exit={() => {}} />
      </AppProvider>,
    );
    return s;
  };

  it('one die or two stands under its own title', async () => {
    const s = await startDice();
    expect(s.text()).toContain('How many?One dieTwo dice');
    await s.close();
  });

  it('the turn’s points stand big beside the name, the roll in a box; banked, they are added to the score, without a snout', async () => {
    const s = await startDice();
    s.tap('Let’s go');
    faces(5);
    s.tap('Roll');
    await s.wait(1200);
    s.tap('Roll');
    await s.wait(1200);
    expect(s.box.querySelector('.mx-claim-value')!.textContent).toBe('+10');
    expect(s.box.querySelector('.bank-slip')!.textContent).toBe('+5');
    expect(s.text()).not.toContain('This turn:');
    s.tap(/Bank 10/);
    expect(s.box.querySelector('.sw-sniff')).toBeNull();
    // The +10 flies to the score, and the score counts up to it.
    const score = () => Number(s.box.querySelector('.fk-chip.on')!.querySelector('.fk-chip-score')!.textContent);
    expect(s.box.querySelector('.mx-claim-value')!.textContent).toBe('+10');
    expect(score()).toBe(0);
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      await s.wait(20);
      seen.add(score());
    }
    expect(seen.size).toBeGreaterThan(4);
    expect(score()).toBe(10);
    await s.close();
  });

  it('rounds as with the pigs: picked in the setup, and after the last one the most points win', async () => {
    const s = await startDice();
    expect(s.box.querySelectorAll('.pt-setting').find((g) => g.getAttribute('aria-label') === 'Rounds')!.textContent).toBe('5101520');
    s.tap('5');
    s.tap('Let’s go');
    expect(s.box.querySelector('.bd-player-sub')!.textContent).toBe('your turn: Round 1 of 5');
    for (let turn = 0; turn < 10; turn++) {
      faces(turn % 2 ? 6 : 5);
      s.tap('Roll');
      await s.wait(1200);
      s.tap(/^Bank/);
      await s.wait(1200);
      if (turn === 9) expect(s.has(/^Next:/)).toBe(false);
      s.tap(turn === 9 ? 'See the final results' : /^Next:/);
      await s.wait(50);
    }
    expect(s.text()).toMatch(/5 rounds.*30 points after 5 rounds\./);
    // (Pigs are for the pigs.)
    expect(s.box.querySelector('.sw-win-pigs')).toBeNull();
    await s.close();
  });

  it('a 1 says “1”', async () => {
    const s = await startDice();
    s.tap('Let’s go');
    faces(1);
    s.tap('Roll');
    await s.wait(1200);
    expect(s.box.querySelector('.bank-slip')!.querySelector('.sw-result-name')!.textContent).toBe('1');
    await s.close();
  });

  it('a 1: Next comes as a button of its own (Roll turned into it, flashing green on the way)', async () => {
    const s = await startDice();
    s.tap('Let’s go');
    const roll = s.box.querySelector('.big-btn');
    faces(1);
    s.tap('Roll');
    await s.wait(1200);
    const next = s.box.querySelector('.big-btn')!;
    expect(next.textContent).toContain('Next');
    expect(next === roll).toBe(false);
    await s.close();
  });
});

it('a picked button changes colour at once: no fade that hangs behind while the setup below changes', () => {
  const css = readFileSync(new URL('../../styles/global.css', import.meta.url), 'utf8');
  expect(/\n\.nf-pill \{[^}]*\}/.exec(css)![0]).toMatch(/transition: transform [^,;]*;/);
});
