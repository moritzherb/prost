import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import KingsCup from './KingsCup';

const players = ['Anna', 'Ben', 'Cleo', 'Dan'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
const table = (crew: typeof players) => (
  <AppProvider>
    <KingsCup players={crew} exit={() => {}} />
  </AppProvider>
);

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

it('the Next button names who is really on next after someone left the crew', async () => {
  const s = await show(table(players));
  const draw = async () => {
    fire(s.box.querySelectorAll('.kc-slot').find((c) => !c.hasAttribute('disabled'))!, 'click');
    await s.wait(3000);
  };
  await draw();
  s.tap(/Next: Ben/);
  await draw();
  await s.render(table(players.slice(1)));
  s.tap(/Next: Cleo/);
  expect(s.box.querySelector('.bd-player-name')!.textContent).toBe('Cleo');
  await s.close();
});
