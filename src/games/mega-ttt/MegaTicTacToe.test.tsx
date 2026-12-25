import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { setDevEntitlements } from '../../premium/store';
import Play from '../../screens/Play';
import { AppProvider } from '../../state/AppState';
import { loadGame } from '../lazy';
import megaTtt from '.';
import * as logic from './logic';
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
  vi.restoreAllMocks();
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
  // The end's button row makes a screen's gaps tighter: here they are so all along.
  expect(css).toMatch(/\.play-screen:has\(\.sticky-action, \.mt-play\) \{/);
  expect(css).toMatch(/\.ended > \.mt-play \{[^}]*padding-bottom: calc\(20px \+ env\(safe-area-inset-bottom\)\)/);
});

it('won: Play again, and Back to games under it, on the start button’s line', async () => {
  const exit = vi.fn();
  const s = await show(
    <AppProvider>
      <MegaTicTacToe players={players.slice(0, 2)} exit={exit} />
    </AppProvider>,
  );
  s.tap('Let’s go');
  expect(s.has('Back to games')).toBe(false);
  for (let i = 0; i < 81 && !s.has('Play again'); i++) fire(s.box.querySelectorAll('.mt-cell').find((c) => !c.hasAttribute('disabled'))!, 'click');
  const foot = s.box.querySelector('.mt-foot')!.querySelector('.end-actions')!;
  expect(foot.querySelectorAll('button').map((b) => b.textContent)).toEqual(['Play again', 'Back to games']);
  s.tap('Back to games');
  expect(exit).toHaveBeenCalled();
  s.tap('Play again');
  expect(s.has('Back to games')).toBe(false);
  await s.close();
});

it('a draw stands in the players’ boxes: under the board there is only room for the buttons', async () => {
  const play = logic.play;
  vi.spyOn(logic, 'play').mockImplementation((...a) => ({ ...play(...a), winner: 'draw' }));
  const s = await show(
    <AppProvider>
      <MegaTicTacToe players={players.slice(0, 2)} exit={() => {}} />
    </AppProvider>,
  );
  s.tap('Let’s go');
  s.tap('Empty');
  expect(s.box.querySelectorAll('.mt-player-sub').map((n) => n.textContent)).toEqual(['A draw', 'A draw']);
  // Still read out, no longer in the way.
  expect(s.box.querySelector('.mt-info')!.className).toContain('sr-only');
  await s.close();
});

it('in a Game Night the way back to it takes the place of Back to games', async () => {
  phone.set('prost:game-nights', JSON.stringify([{ id: 'n1' }]));
  phone.set('prost:game-night-active', JSON.stringify({ id: 'n1' }));
  const play = logic.play;
  vi.spyOn(logic, 'play').mockImplementation((...a) => ({ ...play(...a), winner: 'X' }));
  const s = await show(
    <AppProvider>
      <MegaTicTacToe players={players.slice(0, 2)} exit={() => {}} />
    </AppProvider>,
  );
  s.tap('Let’s go');
  s.tap('Empty');
  expect(s.box.querySelector('.end-actions')!.querySelectorAll('button').map((b) => b.textContent)).toEqual(['Play again', 'Back to Game night']);
  await s.close();
});
