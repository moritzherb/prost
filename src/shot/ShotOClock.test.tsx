import { beforeEach, expect, it, vi } from 'vitest';
import { phone, show } from '../testDom';

const room = vi.hoisted(() => ({ value: {} as Record<string, unknown>, hear: new Set<(d: unknown, from: null) => void>() }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => room.value }));
vi.mock('../lib/themeColor', () => ({ topLayer: () => ({ release() {} }) }));

const { default: ShotOClock } = await import('./ShotOClock');
const { initial, SHOT_COLORS } = await import('./logic');

Object.assign(document, { getElementById: () => null });

const guest = (status: string) => {
  room.value = {
    status,
    role: 'guest',
    code: 'KX7Q',
    myId: 'ana',
    // The host is never offline in its own list.
    members: [{ id: 'host', name: 'Host', host: true, online: true }, { id: 'ana', name: 'Ana', host: false, online: true }],
    onGame: (l: (d: unknown, from: null) => void) => (room.hear.add(l), () => void room.hear.delete(l)),
    sendTo() {},
    sendToHost: () => true,
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  phone.clear();
  room.hear.clear();
});

const waiting = async () => {
  guest('open');
  const app = await show(<ShotOClock />);
  const shot = { ...initial('x'), event: { id: 'e1', color: SHOT_COLORS[0].id } };
  room.hear.forEach((l) => l({ g: 'soc', type: 'state', s: { shot }, v: 1, ack: 0, e: 'h' }, null));
  await app.wait(0);
  app.tap('Close');
  await app.wait(0);
  expect(app.text()).toContain('Waiting for Host');
  return app;
};

it('a guest waiting for the host can carry on when the host is gone', async () => {
  const app = await waiting();
  expect(app.has('The host is gone: carry on')).toBe(false);
  guest('reconnecting');
  await app.render(<ShotOClock />);
  app.tap('The host is gone: carry on');
  await app.wait(0);
  expect(app.text()).not.toContain('Waiting for Host');
  await app.close();
});

it('nobody waits for the host of a room that is closed', async () => {
  const app = await waiting();
  guest('closed');
  await app.render(<ShotOClock />);
  expect(app.text()).not.toContain('Waiting for Host');
  await app.close();
});
