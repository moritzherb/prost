import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import { CAPS } from '../../net/protocol';
import { AppProvider } from '../../state/AppState';
import type { Quiz } from './logic';

type Handler = (data: unknown, from: string) => void;
const room = vi.hoisted(() => ({ value: {} as Record<string, unknown>, handlers: new Set<unknown>() }));
vi.mock('../../net/RoomProvider', () => ({ useRoom: () => room.value }));
const { default: PubQuiz, End, ModeLine } = await import('./PubQuiz');

const member = (id: string, host = false) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#ffd23f', host, online: true, caps: CAPS });
beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  room.handlers.clear();
  room.value = {
    status: 'open',
    role: 'host',
    myId: 'h',
    code: 'KX7Q',
    members: [member('h', true), member('a'), member('b')],
    onGame: (fn: Handler) => (room.handlers.add(fn), () => void room.handlers.delete(fn)),
    sendTo: vi.fn(),
    sendToHost: vi.fn(),
  };
});
afterEach(() => vi.useRealTimers());

describe('Pub Quiz in a room: the host’s phone', () => {
  /** The quiz as phone `id` was last sent it, and its version. */
  const sentTo = (id: string) => (room.value.sendTo as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0] === id).at(-1)![1] as { s: { quiz: Quiz }; v: number };
  const from = async (id: string, s: unknown, n: number, wait: (ms: number) => Promise<void>) => {
    for (const fn of [...room.handlers]) (fn as Handler)({ g: 'pq', type: 'set', s, base: sentTo(id).v, n }, id);
    await wait(10);
  };

  it('takes a player’s own buzz and nothing else', async () => {
    const s = await show(
      <AppProvider>
        <PubQuiz />
      </AppProvider>,
    );
    s.tap('Start the quiz');
    await s.wait(10);
    const { quiz } = sentTo('a').s;
    await from('a', { quiz: { ...quiz, scores: { a: 99, b: 0 } } }, 1, s.wait);
    await from('a', { quiz: null }, 2, s.wait);
    await from('a', { quiz: { ...quiz, phase: 'buzzed', by: 'b', buzzes: { a: 0, b: 1 }, seq: 1 } }, 3, s.wait);
    expect(sentTo('b').s.quiz).toEqual(quiz);
    await from('a', { quiz: { ...quiz, phase: 'buzzed', by: 'a', buzzes: { a: 1, b: 0 }, seq: 1 } }, 4, s.wait);
    expect(sentTo('b').s.quiz.by).toBe('a');
    expect(s.text()).toContain('A buzzed');
    await s.close();
  });

  it('a double tap on Right doesn’t pass by the next question', async () => {
    const s = await show(
      <AppProvider>
        <PubQuiz />
      </AppProvider>,
    );
    s.tap('Start the quiz');
    await s.wait(10);
    const { quiz } = sentTo('a').s;
    await from('a', { quiz: { ...quiz, phase: 'buzzed', by: 'a', buzzes: { a: 1, b: 0 }, seq: 1 } }, 1, s.wait);
    s.tap('Right');
    await s.wait(150);
    s.tap('Nobody knows: next question');
    expect(s.text()).toContain('Question 2 of');
    await s.wait(1000);
    s.tap('Nobody knows: next question');
    expect(s.text()).toContain('Question 3 of');
    await s.close();
  });
});

describe('Pub Quiz: the Speed clock', () => {
  const quiz = { sides: [], deck: [0], at: 0, phase: 'ask', by: null, buzzes: {}, scores: {}, verdict: null, seq: 0, rules: { mode: 'speed', seconds: 30, points: 1, penalty: 0 } } as unknown as Quiz;
  it('counts the time the phone was away', async () => {
    const s = await show(<ModeLine q={quiz} />);
    await s.wait(3000);
    expect(s.text()).toBe('Speed: 27 s left');
    // The app in the background: the clock on the wall goes on, the page’s timers don't.
    vi.setSystemTime(Date.now() + 20_000);
    await s.wait(1000);
    expect(s.text()).toBe('Speed: 6 s left');
    await s.close();
  });
});

it('Pub Quiz: several winners win, one winner wins', async () => {
  const title = async (scores: Record<string, number>) => {
    const sides = ['Tom', 'Mia', 'Ben'].map((name) => ({ id: name, name, color: '#ffd23f', members: [name] }));
    const s = await show(<End q={{ sides, scores, deck: [], phase: 'over' } as unknown as Quiz} />);
    const text = s.box.querySelector('h2')!.textContent;
    await s.close();
    return text;
  };
  expect(await title({ Tom: 3, Mia: 3, Ben: 1 })).toBe('Tom & Mia win');
  expect(await title({ Tom: 3, Mia: 2, Ben: 1 })).toBe('Tom wins');
});
