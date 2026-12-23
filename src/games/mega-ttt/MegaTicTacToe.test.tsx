import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { setDevEntitlements } from '../../premium/store';
import Play from '../../screens/Play';
import { AppProvider } from '../../state/AppState';
import { loadGame } from '../lazy';
import megaTtt from '.';
import MegaTicTacToe from './MegaTicTacToe';

// Colours the tests’ browser doesn’t know.
vi.mock('../../lib/useTopTint', () => ({ useTopTint: () => {} }));
// The settings sheet, only what the test needs of it.
vi.mock('./RulesSheet', () => ({
  default: ({ open, rules, onRules, onClose }: { open: boolean; rules: object; onRules: (r: object) => void; onClose: () => void }) =>
    open && (
      <>
        <button onClick={() => onRules({ ...rules, blitz: 10 })}>Blitz</button>
        <button onClick={onClose}>Save</button>
      </>
    ),
}));

const players = ['Anna', 'Ben', 'Cleo'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  setDevEntitlements([]);
  vi.useRealTimers();
});

it('someone who left the crew while “Who plays?” shows does not play', async () => {
  const pick = (crew: typeof players) => (
    <AppProvider>
      <MegaTicTacToe players={crew} exit={() => {}} />
    </AppProvider>
  );
  const s = await show(pick(players));
  await s.render(pick(players.slice(1)));
  expect(s.find('Pick two players')!.hasAttribute('disabled')).toBe(true);
  s.tap(/Cleo/);
  s.tap('Let’s go');
  expect(s.text()).toContain('Ben starts');
  expect(s.text()).not.toContain('Anna');
  await s.close();
});

it('Blitz: a game started over runs its clock, also when the last one was paused', async () => {
  setDevEntitlements(['premium']);
  phone.set('prost:players', JSON.stringify(players.slice(0, 2)));
  await loadGame(megaTtt);
  const s = await show(
    <AppProvider>
      <Play game={megaTtt} />
    </AppProvider>,
  );
  await s.wait(10);
  s.tap('Let’s go');
  s.tap('Board & rules');
  s.tap('Blitz');
  s.tap('Save');
  const clock = () => s.box.querySelector('.mt-clock')!;
  s.tap('Empty');
  s.tap(/s left/);
  expect(clock().className).toContain('paused');
  s.tap('Start over');
  // The question's own button, over the one in the bar.
  fire([...document.querySelectorAll('button')].filter((b) => b.textContent === 'Start over').at(-1) as never, 'click');
  s.tap('Empty');
  expect(clock().className).not.toContain('paused');
  await s.wait(3000);
  expect(clock().textContent).toBe('7');
  await s.close();
});

it('gives the board’s foot its full room from the first move on, so winning moves nothing', () => {
  const css = readFileSync('src/styles/global.css', 'utf8');
  expect(css).toMatch(/\n\.mt-foot \{[^}]*\n  height: 108px;/);
  expect(css).toMatch(/\.ended > \.mt-play \{[^}]*padding-bottom: calc\(20px \+ env\(safe-area-inset-bottom\)\)/);
});
