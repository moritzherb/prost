import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import Titanic from './Titanic';

const players = ['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
const saved = () => JSON.parse(phone.get('prost:titanic:game')!);
const start = (game: object) => {
  phone.set('prost:titanic:game', JSON.stringify(game));
  return show(
    <AppProvider>
      <Titanic players={players as never} exit={() => {}} />
    </AppProvider>,
  );
};

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Titanic: pouring', () => {
  it('fills while the button is held, then the next one pours', async () => {
    const s = await start({ level: 0, sink: 0.95, mode: 'shot', turn: 0, pours: 0, sunk: null });
    fire(s.find('Hold to pour')!, 'pointerdown', { pointerId: 1 });
    await s.wait(1000);
    fire(s.find('Hold to pour')!, 'pointerup', { pointerId: 1 });
    expect(saved().level).toBeGreaterThan(0.18);
    expect(saved().level).toBeLessThan(0.24);
    expect(saved()).toMatchObject({ turn: 1, pours: 1, sunk: null });
    await s.close();
  });

  it('does not pour on for the time the app was away', async () => {
    const s = await start({ level: 0, sink: 0.95, mode: 'shot', turn: 0, pours: 0, sunk: null });
    // No frames while the app is in the background; the first one back comes ten seconds later.
    let frame: ((t: number) => void) | undefined;
    vi.stubGlobal('requestAnimationFrame', (fn: (t: number) => void) => ((frame = fn), 1));
    fire(s.find('Hold to pour')!, 'pointerdown', { pointerId: 1 });
    await s.wait(10_000);
    frame!(performance.now());
    fire(s.find('Hold to pour')!, 'pointerup', { pointerId: 1 });
    await s.wait(10);
    expect(saved().sunk).toBeNull();
    expect(saved().level).toBeLessThan(0.05);
    await s.close();
  });

  it('has the way back to the games on its end screen', async () => {
    const s = await start({ level: 0.5, sink: 0.5, mode: 'shot', turn: 0, pours: 3, sunk: 'Tom' });
    expect(s.text()).toContain('Tom sank it');
    expect(s.has('Back to games')).toBe(true);
    await s.close();
  });
});
