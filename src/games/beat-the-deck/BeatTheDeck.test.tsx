import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { setDevEntitlements } from '../../premium/store';
import { AppProvider } from '../../state/AppState';
import BeatTheDeck from './BeatTheDeck';

beforeEach(() => {
  phone.clear();
  setDevEntitlements(['premium']);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  setDevEntitlements([]);
  vi.useRealTimers();
});
const open = (rules: object) => {
  phone.set('prost:beat-the-deck:setup', JSON.stringify({ places: 9, level: 'normal', mode: 'classic', ...rules }));
  return show(
    <AppProvider>
      <BeatTheDeck players={[]} exit={() => {}} />
    </AppProvider>,
  );
};

it('Time attack: Play again right after the time ran out is a game with the whole time', async () => {
  const s = await open({ mode: 'time' });
  await s.wait(180_000);
  await s.wait(500);
  s.tap('Play again');
  await s.wait(3000);
  expect(s.text()).not.toContain('The deck wins');
  expect(s.text()).toContain('177 s left');
  await s.close();
});

it('Hard: the place just used can’t be picked again, so Higher and Lower never do nothing', async () => {
  const s = await open({ level: 'hard' });
  const places = () => s.box.querySelectorAll('.btd-place');
  fire(places()[4], 'click');
  s.tap('Higher');
  await s.wait(3000);
  expect(places()[4].hasAttribute('disabled')).toBe(true);
  expect(s.find('Higher')!.hasAttribute('disabled')).toBe(true);
  expect(places()[3].hasAttribute('disabled')).toBe(false);
  await s.close();
});

it('a double tap on Higher is one guess', async () => {
  const s = await open({ level: 'easy', mode: 'survival' });
  const pile = () => s.box.querySelector('.sol-pile-n')!.textContent;
  const before = Number(pile());
  fire(s.box.querySelectorAll('.btd-place')[4], 'click');
  s.tap('Higher');
  await s.wait(150);
  if (s.find('Higher')?.hasAttribute('disabled') === false) s.tap('Higher');
  await s.wait(1000);
  expect(Number(pile())).toBe(before - 1);
  await s.close();
});
