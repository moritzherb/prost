import { phone, show } from '../testDom';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* Premium bought, or running out, while a locked shelf is on the screen (the store app says so to the page). */
vi.stubGlobal('__PROST_NATIVE__', { platform: 'ios', version: '1.0.0', storeSafe: true });
vi.stubGlobal('ReactNativeWebView', { postMessage: () => {} });
const { default: PresetShelf } = await import('./PresetShelf');

const owns = (...active: string[]) => act(() => (window as never as { __prostNative: (m: object) => void }).__prostNative({ type: 'entitlements', active }));
const shelf = <PresetShelf feature="schweinerei.challenges" title="Custom challenges" spec={{ game: 'schweinerei', kind: 'rules', data: (x) => x }} onPick={() => {}} onEdit={() => {}} />;

beforeEach(() => {
  phone.clear();
  owns();
});

describe('a shelf on the screen as Premium changes', () => {
  it('opens as Premium arrives, and locks as it ends, without the screen falling over', async () => {
    const ui = await show(shelf);
    expect(ui.box.querySelector('.preset-locked')).not.toBeNull();
    owns('premium');
    expect(ui.box.querySelector('.preset-locked')).toBeNull();
    expect(ui.text()).toContain('Nothing saved yet');
    owns();
    expect(ui.box.querySelector('.preset-locked')).not.toBeNull();
    await ui.close();
  });
});
