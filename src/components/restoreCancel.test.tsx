import { fire, phone, show } from '../testDom';
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

/* "Bring in a backup" cancelled while the server still looks for it: this phone keeps what it has. */
vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public');
const m = vi.hoisted(() => ({ answer: (_: object) => {}, reloads: 0 }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc: () => new Promise((yes) => (m.answer = yes)) }) }));
vi.mock('../net/account', () => ({ useAccount: () => ({ permanent: false }), refreshAccount: async () => undefined }));
vi.mock('../net/accountSync', () => ({ forgetSynced: () => {}, syncAfterRestore: () => {} }));
vi.mock('../net/backupSync', () => ({ backupMade: () => {}, useSync: () => ({ on: false, at: 0, lost: false }), setSyncOn: () => {} }));
vi.mock('../net/social', () => ({ forgetJoined: () => {} }));
vi.mock('../progress/season', () => ({ forgetProgress: () => {} }));
Object.assign(document, { oninput: null });
Object.assign(location, { reload: () => void m.reloads++ });
const { default: CloudBackup } = await import('./CloudBackup');

beforeEach(() => {
  vi.useFakeTimers();
  phone.clear();
  document.body.textContent = '';
  phone.set('prost:players', '["Mia"]');
  m.reloads = 0;
});

async function ask(ui: Awaited<ReturnType<typeof show>>) {
  ui.tap(/^Bring in a backup/);
  await ui.wait(50);
  fire(Object.assign(document.body.querySelector('.code-input')!, { type: 'text', value: 'ABCDEFGHJKMN' }) as never, 'input');
  fire(document.body.querySelector('.join-row') as never, 'submit');
}

it('a backup that comes after Cancel is not brought in; without Cancel it is', async () => {
  const ui = await show(<CloudBackup />);
  await ask(ui);
  ui.tap('Cancel');
  await ui.wait(300);
  await act(async () => m.answer({ data: { 'prost:players': '["Ben"]' }, error: null }));
  expect(phone.get('prost:players')).toBe('["Mia"]');
  expect(m.reloads).toBe(0);
  await ask(ui);
  await act(async () => m.answer({ data: { 'prost:players': '["Ben"]' }, error: null }));
  expect(phone.get('prost:players')).toBe('["Ben"]');
  expect(m.reloads).toBe(1);
  await ui.close();
});

it('what went wrong is gone when the sheet is opened again', async () => {
  const ui = await show(<CloudBackup />);
  await ask(ui);
  await act(async () => m.answer({ data: null, error: null }));
  expect(ui.text()).toContain('Nothing found under this code.');
  ui.tap('Cancel');
  await ui.wait(300);
  ui.tap(/^Bring in a backup/);
  await ui.wait(50);
  expect(ui.text()).not.toContain('Nothing found under this code.');
  await ui.close();
});
