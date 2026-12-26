import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

it('the Question Master’s pill comes like the mates’ and the rule’s, and only with her own card', async () => {
  // (Without movement the drawn card has landed at once.)
  const calm = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList);
  const s = await show(table(players));
  const pill = () => s.box.querySelectorAll('.kc-chip').find((c) => /is Question Master/.test(c.getAttribute('aria-label') ?? ''));
  for (let i = 0; i < 52 && !pill(); i++) {
    s.find(/^Next: /) && s.tap(/^Next: /);
    fire(s.box.querySelectorAll('.kc-slot').find((c) => !c.hasAttribute('disabled'))!, 'click');
    await s.wait(3000);
  }
  expect(pill()!.className).toBe('kc-chip settle');
  s.tap(/^Next: /);
  await s.wait(50);
  expect(pill()?.className ?? 'kc-chip').toBe('kc-chip');
  await s.close();
  calm.mockRestore();
});

const css = readFileSync(join(__dirname, '../../styles/global.css'), 'utf8');

it('a mate or rule just set comes as the grey pill it stays, never green first', () => {
  expect(/@keyframes kc-chip-settle \{[^@]*?\n\}/.exec(css)![0]).not.toMatch(/background|accent/);
});

it('Rulebreaker’s picture runs behind the bar and the Next button, no ground of their own', () => {
  // Its orange is the page's ground (--bg, useLightGround), and that is what both of them paint.
  expect(css).toMatch(/\n\.play-screen > \.top-bar \{[^}]*\sbackground: var\(--bg\);/);
  expect(css).toMatch(/\n\.sticky-action \{[^}]*\sbackground: linear-gradient\(to top, var\(--bg\) 70%, transparent\);/);
  expect(css).not.toMatch(/\.kl\)? > \.(top-bar|sticky-action) \{[^}]*background/);
});

it('a pill already in play stands still: only the one just set moves', () => {
  expect(css).toMatch(/\.kc-chips > \.kc-chip \{\s*animation: none;/);
  expect(css).toMatch(/\.kc-chips > \.kc-chip\.settle \{\s*animation: kc-chip-settle/);
});
