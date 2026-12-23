import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { save } from '../../lib/storage';
import { setDevEntitlements } from '../../premium/store';
import { phone, show } from '../../testDom';
import { AppProvider, type Player } from '../../state/AppState';
import PubQuizSolo from './PubQuizSolo';

const crew = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const screen = (players: Player[]) => (
  <AppProvider>
    <PubQuizSolo players={players} exit={() => {}} />
  </AppProvider>
);
type Screen = Awaited<ReturnType<typeof show>>;
/** Whose question it is: marked among the scores. */
const on = (s: Screen) => s.box.querySelector('.pq-score.mine')?.querySelector('.pq-score-name')?.textContent;
const points = (s: Screen, name: string) => s.box.querySelectorAll('.pq-score').find((x) => x.textContent.startsWith(name))?.textContent.slice(name.length);
async function answer(s: Screen, knew: boolean) {
  await s.wait(2000);
  s.tap('Show answer');
  s.tap(knew ? 'Knew it' : 'Didn’t know');
}

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('Pub Quiz on one phone: the crew changes during the quiz', () => {
  it('the question on screen stays with whoever it is for; the new player follows in turn', async () => {
    const s = await show(screen(crew.slice(0, 2)));
    s.tap('Start the quiz');
    await answer(s, true);
    await answer(s, true);
    expect(on(s)).toBe('Lena');
    await s.render(screen(crew));
    expect(on(s)).toBe('Lena');
    const order = [];
    for (let i = 0; i < 6; i++) {
      await answer(s, true);
      order.push(on(s));
    }
    expect(order).toEqual(['Tom', 'Mia', 'Lena', 'Tom', 'Mia', 'Lena']);
    await s.close();
  });

  it('a player taken out gets no more questions', async () => {
    const s = await show(screen(crew));
    s.tap('Start the quiz');
    await answer(s, true);
    expect(on(s)).toBe('Tom');
    await s.render(screen([crew[0], crew[2]]));
    expect(on(s)).toBe('Mia');
    await answer(s, true);
    expect(on(s)).toBe('Lena');
    expect(s.text()).not.toContain('Tom');
    await s.close();
  });

  it('down to one player, answers still count', async () => {
    const s = await show(screen(crew.slice(0, 2)));
    s.tap('Start the quiz');
    await answer(s, true);
    await answer(s, true);
    await s.render(screen(crew.slice(0, 1)));
    await answer(s, true);
    await answer(s, true);
    expect(points(s, 'Lena')).toBe('3');
    await s.close();
  });
});

describe('Pub Quiz on one phone: Speed', () => {
  afterEach(() => setDevEntitlements([]));
  it('the clock no longer says "didn’t know" once the answer shows', async () => {
    setDevEntitlements(['premium']);
    save('pub-quiz:setup', { rules: { mode: 'speed', seconds: 10 } });
    const s = await show(screen(crew.slice(0, 2)));
    s.tap('Start the quiz');
    await s.wait(8000);
    s.tap('Show answer');
    await s.wait(5000);
    s.tap('Knew it');
    expect(points(s, 'Lena')).toBe('1');
    await s.close();
  });
});
