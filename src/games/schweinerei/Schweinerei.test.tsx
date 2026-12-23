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

  it('the turn’s points stand big beside the name, the roll in a box, and banking puts the snout on the score', async () => {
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
    expect(s.box.querySelector('.sw-sniff')?.parentNode === s.box.querySelector('.fk-chip.on')).toBe(true);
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
