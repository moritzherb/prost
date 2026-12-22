import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { setLang, t } from '../i18n';
import de from '../i18n/de';
import { adGame, sum } from '../economy/RewardPanel';
import type { WaitingReward } from '../economy/ads';
import AppDie from './AppDie';
import Dice, { Die, fill } from './Dice';

const html = renderToStaticMarkup;
/** What a screen reader gets: everything but what is hidden from it. */
const spoken = (h: string) => h.replace(/<svg.*?<\/svg>/gs, '').replace(/<span[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const drawing = (h: string) => h.match(/<svg.*<\/svg>/s)![0].replace(/_?[rR]_?[0-9a-z]+_?(?=[fl])/g, '');

afterEach(() => setLang('en'));

describe('Dice', () => {
  it('draws the app die itself, hidden from screen readers', () => {
    expect(drawing(html(<Dice n={10} />))).toBe(drawing(html(<AppDie />)));
    expect(html(<Dice n={10} />)).toMatch(/<svg viewBox="100 96 312 328"[^>]*aria-hidden="true"/);
  });

  it('says the amount once, with the currency', () => {
    expect(spoken(html(<Dice n={10} />))).toBe('10 Dice');
    expect(spoken(html(<Dice n={25} sign />))).toBe('+25 Dice');
    expect(spoken(html(<Die />))).toBe('Dice');
    // Counting up: the final amount only, never the numbers on the way.
    expect(spoken(html(<Dice n={15} sign shown={7} />))).toBe('+15 Dice');
    expect(html(<Dice n={15} sign shown={7} />)).toMatch(/data-final="\+15"[^>]*>\+7</);
  });

  it('writes balances, gains and losses in both languages', () => {
    const of = (n: number, sign = false) => spoken(html(<Dice n={n} sign={sign} />));
    expect([of(1250), of(1250, true), of(-30), of(-30, true), of(0, true)]).toEqual(['1,250 Dice', '+1,250 Dice', '-30 Dice', '-30 Dice', '0 Dice']);
    setLang('de');
    expect([of(1250), of(-1250, true)]).toEqual(['1.250 Dice', '-1.250 Dice']);
  });

  it('has three sizes, all from the stylesheet', () => {
    for (const size of ['compact', 'normal', 'large'] as const) expect(html(<Dice n={1} size={size} />)).toContain(`class="dice dice-${size}"`);
    const css = readFileSync(new URL('../styles/global.css', import.meta.url), 'utf8');
    const block = css.slice(css.indexOf('/* ---------- The currency'), css.indexOf('/* ---------- Wallet'));
    expect(block).toContain('height: 0.9em');
    expect(block).toContain('aspect-ratio: 312 / 328');
    expect(block).toContain('white-space: nowrap');
    expect(block).not.toMatch(/\d(px)\b/);
  });

  it('stands inside translated sentences', () => {
    expect(spoken(html(<p>{fill(t('Claim {amount}'), { amount: <Dice n={15} sign /> })}</p>))).toBe('Claim +15 Dice');
    setLang('de');
    expect(spoken(html(<p>{fill(t('Claim {amount}'), { amount: <Dice n={15} sign /> })}</p>))).toBe('+15 Dice abholen');
  });
});

it('no text names the currency in words any more', () => {
  const named = /dice[ -]?coin|würfelmünz/i;
  expect(Object.entries(de).filter(([en, g]) => named.test(en) || named.test(g))).toEqual([]);
  expect(readFileSync(new URL('../../public/privacy.html', import.meta.url), 'utf8')).not.toMatch(/dice\s+coin|würfelmünz/i);
});

describe('the reward panel', () => {
  const T = '11111111-1111-4111-8111-111111111111';
  const reward = (x: Partial<WaitingReward> = {}): WaitingReward => ({ session: T, coins: 10, day: null, waiting: true, ads: true, odds: [{ multiplier: 2, weight: 1 }], ticket: null, ...x });
  const ticket = (confirmed: boolean) => ({ ticket: T, base: 10, multiplier: 3, bonus: 20, confirmed, refused: confirmed ? 'expired' : null, balance: 0 });

  it('adds up everything waiting, day bonus included', () => {
    expect(sum([reward({ day: 5 }), reward(), reward({ coins: 0, day: 5 })])).toBe(30);
  });

  it('offers the newest game whose ad was not used, and none with ads off', () => {
    const older = reward({ session: T.replace(/1/g, '2') });
    expect(adGame([reward(), older])?.session).toBe(T);
    expect(adGame([reward({ ticket: ticket(false) }), older])?.session).toBe(T);
    expect(adGame([reward({ ticket: ticket(true) }), older])?.session).toBe(older.session);
    expect(adGame([reward({ coins: 0, day: 5 })])).toBeUndefined();
    expect(adGame([reward({ ads: false })])).toBeUndefined();
  });
});
