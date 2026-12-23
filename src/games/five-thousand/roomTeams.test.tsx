import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import { ROOM_CAPS } from '../../net/protocol';
import { setDevEntitlements } from '../../premium/store';
import { AppProvider } from '../../state/AppState';
import FiveThousandOnline from './FiveThousandOnline';

const members = ['Anna', 'Ben', 'Cleo', 'Dan'].map((name, i) => ({ id: name, name, avatar: '🙂', color: '#ffd23f', host: i === 0, online: true, caps: Object.values(ROOM_CAPS) }));
const dealt = vi.hoisted(() => ({ last: null as { g: { side?: number[]; current: number } } | null }));
vi.mock('../../net/shared', async (original) => ({
  ...(await original<object>()),
  useShared: (_: string, first: unknown) => ({ state: first, set: (s: never) => void (dealt.last = s), room: { members }, isHost: true, myId: 'Anna' }),
}));
vi.mock('../../net/photos', async (original) => ({ ...(await original<object>()), usePhotoOf: () => () => undefined }));

beforeEach(() => {
  phone.clear();
  dealt.last = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  setDevEntitlements([]);
  vi.useRealTimers();
});

it('5000 in a room: the host taps players into teams, picks who starts, and that is what is dealt', async () => {
  setDevEntitlements(['premium']);
  phone.set('prost:five-thousand-teams', '2');
  const s = await show(
    <AppProvider>
      <FiveThousandOnline />
    </AppProvider>,
  );
  expect(s.text()).toContain('Tap a player at the top to change their team.');
  s.tap(/^.*Anna.*Team 1/);
  expect(s.has(/^.*Anna.*Team 2/)).toBe(true);
  s.tap('Starts: Anna');
  s.tap('Let’s go');
  // Anna changed places with Ben.
  expect(dealt.last!.g.side).toEqual([1, 0, 0, 1]);
  expect(dealt.last!.g.current).toBe(1);
  await s.close();
});
