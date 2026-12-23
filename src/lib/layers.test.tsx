import { FakeNode, fire, show } from '../testDom';
import { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PassPanel } from '../home/PassPanel';

vi.stubGlobal('__PROST_NATIVE__', { platform: 'android', version: '1.0.0', storeSafe: true });
vi.mock('../hub/loadPass', () => ({ loadPass: async () => ({ PassBody: () => null }) }));
const { default: Sheet } = await import('../components/Sheet');
const { default: Alert } = await import('../components/Alert');
const { default: PhotoCrop } = await import('../components/PhotoCrop');
const { default: Paywall } = await import('../premium/Paywall');
const { getPaywall, openPaywall, closePaywall } = await import('../premium/paywallStore');
const { usePassPanel } = await import('../home/PassPanel');
const { default: LibrarySearch } = await import('../home/LibrarySearch');

const escape = () => fire(document.body as never, 'keydown', { key: 'Escape' });
/** The phone's back button, as the store app sends it. */
const back = () => act(() => (window as never as { __prostNative: (m: object) => void }).__prostNative({ type: 'back' }));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => act(closePaywall));

describe('what lies over a screen closes one at a time', () => {
  it('a sheet over a sheet: Escape and back close the top one, then the one under it', async () => {
    const open = { first: true, second: true };
    function Two() {
      const [, again] = useState(0);
      const close = (k: 'first' | 'second') => () => ((open[k] = false), again((n) => n + 1));
      return (
        <Sheet open={open.first} onClose={close('first')} title="First">
          <Sheet open={open.second} onClose={close('second')} title="Second">
            {null}
          </Sheet>
        </Sheet>
      );
    }
    open.second = false;
    const ui = await show(<Two />);
    open.second = true;
    await ui.render(<Two />);
    escape();
    expect(open).toEqual({ first: true, second: false });
    escape();
    expect(open).toEqual({ first: false, second: false });
    await ui.close();
  });

  it('an alert over a sheet: only the alert is cancelled', async () => {
    const did: string[] = [];
    const sheet = (alert: boolean) => (
      <Sheet open onClose={() => did.push('sheet')} title="Games">
        {alert && <Alert title="Delete?" text="Gone." action="Delete" onConfirm={() => {}} onCancel={() => did.push('alert')} />}
      </Sheet>
    );
    const ui = await show(sheet(false));
    await ui.render(sheet(true));
    back();
    expect(did).toEqual(['alert']);
    await ui.close();
  });

  it('moving a photo into its circle: back is Cancel', async () => {
    const cancel = vi.fn();
    const ui = await show(<PhotoCrop img={{ naturalWidth: 100, naturalHeight: 100, src: '' } as HTMLImageElement} onCancel={cancel} />);
    back();
    expect(cancel).toHaveBeenCalledTimes(1);
    await ui.close();
  });

  it('the Premium sheet over the Season Pass: back closes the sheet, the pass stays', async () => {
    let pass!: { api: PassPanel; open: boolean };
    function Home() {
      const p = usePassPanel();
      pass = p;
      return (
        <>
          {p.node}
          <Paywall />
        </>
      );
    }
    const ui = await show(<Home />);
    act(() => pass.api.settle(true));
    act(() => openPaywall());
    back();
    expect({ premium: getPaywall().open, pass: pass.open }).toEqual({ premium: false, pass: true });
    back();
    expect(pass.open).toBe(false);
    await ui.close();
  });

  it('nothing open any more: back leaves the app from home, and Escape does nothing', async () => {
    const posted: string[] = [];
    vi.stubGlobal('ReactNativeWebView', { postMessage: (m: string) => posted.push(m) });
    const close = vi.fn();
    const ui = await show(<LibrarySearch onClose={close} />);
    back();
    expect(close).toHaveBeenCalledTimes(1);
    await ui.close();
    back();
    escape();
    expect(close).toHaveBeenCalledTimes(1);
    expect(posted).toContain('{"type":"exit"}');
  });
});

describe('the focus, in a dialog', () => {
  /** What has the focus now, by its words. */
  const focused = () => (document.activeElement as unknown as FakeNode | null)?.textContent;
  const tab = (shiftKey = false) => fire(document.body as never, 'keydown', { key: 'Tab', shiftKey });

  it('moves in, goes round inside with Tab, and is back where it was after', async () => {
    vi.spyOn(FakeNode.prototype, 'focus').mockImplementation(function (this: FakeNode) {
      Object.assign(document, { activeElement: this });
    });
    const ui = await show(<button type="button">Photo</button>);
    ui.find('Photo')!.focus();
    const crop = <PhotoCrop img={{ naturalWidth: 100, naturalHeight: 100, src: 'x' } as HTMLImageElement} onCancel={() => {}} />;
    const over = await show(crop);
    expect(focused()).toBe('Cancel');
    tab(true);
    tab();
    expect(focused()).not.toBe('Photo');
    ui.find('Use photo')!.focus();
    tab();
    expect((document.activeElement as unknown as FakeNode).localName).toBe('input');
    tab(true);
    expect(focused()).toBe('Use photo');
    await over.close();
    expect(focused()).toBe('Photo');
    await ui.close();
  });
});
