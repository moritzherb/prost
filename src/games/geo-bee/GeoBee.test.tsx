import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { load, save } from '../../lib/storage';
import { AppProvider, type Player } from '../../state/AppState';
import { phone, show } from '../../testDom';
import GeoBee from './GeoBee';
import { guess, newGeo, type CountriesData, type Geo, type WorldData } from './logic';
import world from './data/world.json';
import countries from './data/countries.json';

const crew = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const screen = (players: Player[]) => (
  <AppProvider>
    <GeoBee players={players} exit={() => {}} />
  </AppProvider>
);
const kept = () => load<Geo | null>('geo-bee:game', null)!;

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('Geography Bee on one phone: a player is taken out during the game', () => {
  const pin = { lat: 48, lon: 11 };
  const start = () => newGeo('world', crew, 3, world as unknown as WorldData, countries as unknown as CountriesData);

  it('the phone is no longer passed to them, and the round ends without them', async () => {
    save('geo-bee:game', guess(start(), 'p0', pin));
    const s = await show(screen(crew));
    await vi.dynamicImportSettled();
    await s.wait(10);
    expect(s.text()).toContain('Pass the phone to Tom');
    await s.render(screen([crew[0], crew[2]]));
    expect(s.text()).toContain('Pass the phone to Mia');
    await s.close();

    save('geo-bee:game', guess(guess(start(), 'p0', pin), 'p2', pin));
    const s2 = await show(screen(crew));
    await s2.wait(10);
    expect(s2.text()).toContain('Pass the phone to Tom');
    await s2.render(screen([crew[0], crew[2]]));
    expect(kept().phase).toBe('reveal');
    await s2.close();
  });

  it('they aren’t in the next game either', async () => {
    save('geo-bee:game', { ...start(), phase: 'over' });
    const s = await show(screen([crew[0], crew[2]]));
    await vi.dynamicImportSettled();
    await s.wait(10);
    s.tap('Play again');
    expect(kept().players.map((p) => p.name)).toEqual(['Lena', 'Mia']);
    await s.close();
  });
});
