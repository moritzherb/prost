import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAPS } from '../../net/protocol';
import { AppProvider, type Player } from '../../state/AppState';
import { phone, show } from '../../testDom';

const room = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('../../net/RoomProvider', () => ({ useRoom: () => room.value }));
const celebrate = vi.hoisted(() => vi.fn());
vi.mock('../../lib/fx', async (original) => ({ ...(await original<object>()), celebrate }));
const { default: QuizBoard, QuizBoardOnline } = await import('./QuizBoard');

const crew = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const local = (players: Player[]) => (
  <AppProvider>
    <QuizBoard players={players} exit={() => {}} />
  </AppProvider>
);
const inRoom = (players: Player[]) => {
  room.value = {
    status: 'open',
    role: 'host',
    myId: 'h',
    code: 'KX7Q',
    members: [{ ...crew[0], id: 'h', name: 'Host', host: true, online: true, caps: CAPS }, ...players.map((p) => ({ ...p, host: false, online: true, caps: CAPS }))],
    onGame: () => () => {},
    sendTo: () => {},
    sendToHost: () => true,
  };
  return (
    <AppProvider>
      <QuizBoardOnline />
    </AppProvider>
  );
};

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

type Screen = Awaited<ReturnType<typeof show>>;
/** One clue nobody knows: from then on there is a game to end. */
const playOne = (s: Screen) => {
  s.tap(/200/);
  s.tap('Nobody knows');
  s.tap('Back to the board');
};

describe('Quiz Board', () => {
  it('has nothing to end before a clue has been played', async () => {
    const s = await show(local(crew));
    s.tap('Start');
    const row = () => s.box.querySelector('.sticky-action')!;
    expect(row().style.visibility).toBe('hidden');
    playOne(s);
    expect(row().style.visibility).not.toBe('hidden');
    await s.close();
  });

  it('the board has as many categories as chosen, the chosen ones among them', async () => {
    const s = await show(local(crew));
    s.tap('Categories: Less');
    s.tap('Categories: Less');
    s.tap('Space');
    s.tap('Music');
    expect(s.text()).toContain('1 drawn at random');
    s.tap('Start');
    const cats = s.box.querySelectorAll('.qb-cat').map((c) => c.textContent);
    expect(cats).toHaveLength(3);
    expect(cats.slice(0, 2)).toEqual(['Music', 'Space']);
    await s.close();
  });

  it.each([
    ['one phone', local],
    ['a room', inRoom],
  ])('a new board is for who is still here (%s)', async (_where, screen) => {
    const s = await show(screen(crew));
    s.tap('Start');
    expect(s.text()).toContain('Lena');
    await s.render(screen(crew.slice(1)));
    playOne(s);
    await s.wait(1000);
    s.tap('End the game');
    s.tap('New board');
    const names = s.box.querySelectorAll('.qb-scores-name').map((n) => n.textContent);
    expect(names).toEqual(['Tom', 'Mia']);
    expect(s.text()).toContain('Tom picks a clue.');
    await s.close();
  });

  it('ended before anyone scored, it has no winner and no confetti', async () => {
    const s = await show(local(crew));
    s.tap('Start');
    playOne(s);
    await s.wait(1000);
    celebrate.mockClear();
    s.tap('End the game');
    expect(s.box.querySelector('h2')!.textContent).toBe('Game over');
    expect(s.box.querySelector('.vr-results')!.children.map((l) => l.className)).toEqual(['', '', '']);
    expect(celebrate).not.toHaveBeenCalled();
    await s.close();
  });

  it('a double tap on “Back to the board” doesn’t end the game', async () => {
    const s = await show(local(crew));
    s.tap('Start');
    s.tap(/200/);
    s.tap('Nobody knows');
    s.tap('Back to the board');
    await s.wait(150);
    s.tap('End the game');
    expect(s.text()).toContain('picks a clue.');
    await s.wait(1000);
    s.tap('End the game');
    expect(s.has('New board')).toBe(true);
    await s.close();
  });
});
