import { describe, expect, it } from 'vitest';
import { linker } from './serverSync';

const ID = '11111111-1111-4111-8111-111111111111';
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(userId: string | null = ID) {
  const sent: unknown[] = [];
  let synced = 0;
  const handle = linker({ userId: async () => userId, send: (m) => sent.push(m), sync: async () => void synced++ });
  return { handle, sent, synced: () => synced };
}

describe('linking purchases to the server', () => {
  it('links once a session when the store says the user owns something', async () => {
    const { handle, sent } = setup();
    handle({ type: 'entitlements', active: [] });
    await flush();
    expect(sent).toEqual([]);
    handle({ type: 'entitlements', active: ['premium'] });
    handle({ type: 'entitlements', active: ['premium'] });
    await flush();
    expect(sent).toEqual([{ type: 'identity', userId: ID }]);
  });

  it('asks the server to re-read RevenueCat once the store app has logged in after its own link', async () => {
    const { handle, synced } = setup();
    handle({ type: 'purchase', product: 'p', result: 'ok' });
    await flush();
    handle({ type: 'identified' });
    await flush();
    expect(synced()).toBe(1);
    // A second logIn without a new link (the paywall opening again) asks the server nothing.
    handle({ type: 'identified' });
    await flush();
    expect(synced()).toBe(1);
  });

  it('a logIn the paywall asked for alone does not use up the sync limit', async () => {
    const { handle, synced } = setup();
    for (let i = 0; i < 8; i++) handle({ type: 'identified' });
    await flush();
    expect(synced()).toBe(0);
  });

  it('links again after a purchase or a restore, not after a cancel', async () => {
    const { handle, sent } = setup();
    handle({ type: 'purchase', product: 'p', result: 'cancelled' });
    await flush();
    expect(sent).toEqual([]);
    handle({ type: 'purchase', product: 'p', result: 'ok' });
    handle({ type: 'purchase', product: null, result: 'restored' });
    await flush();
    expect(sent).toHaveLength(2);
  });

  it('does nothing without a backend user', async () => {
    const { handle, sent } = setup(null);
    handle({ type: 'entitlements', active: ['premium'] });
    await flush();
    expect(sent).toEqual([]);
  });
});
