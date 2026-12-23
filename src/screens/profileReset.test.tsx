import { phone, show } from '../testDom';
import { expect, it, vi } from 'vitest';

vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: {} }) }));
const { loadStats, recordFinished } = await import('../lib/stats');
const { default: Profile } = await import('./Profile');

it('"Reset stats" wants its second tap soon: later it is only the first one again', async () => {
  vi.useFakeTimers();
  phone.clear();
  recordFinished('speed', Date.now());
  const ui = await show(<Profile />);
  ui.tap('Reset stats');
  await ui.wait(4000);
  ui.tap(/Tap again to reset your stats|Reset stats/);
  expect(loadStats().played.speed).toBe(1);
  ui.tap('Tap again to reset your stats');
  expect(loadStats().played.speed).toBeUndefined();
  await ui.close();
});
