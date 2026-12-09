import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// No DOM in these tests: just enough of a window and a document for lib/appHeight.ts.
class El {
  isContentEditable = false;
}
class Input extends El {
  constructor(public type = 'text') {
    super();
  }
}
type Handler = (e: { target: unknown }) => void;

let on: Record<string, Handler[]>;
let vars: Record<string, string>;
let win: { innerWidth: number; innerHeight: number; addEventListener: (k: string, f: Handler) => void };
let doc: { activeElement: unknown; documentElement: unknown; addEventListener: (k: string, f: Handler) => void };

const fire = (k: string, target: unknown = null) => on[k]?.forEach((f) => f({ target }));
const resize = (w: number, h: number) => {
  win.innerWidth = w;
  win.innerHeight = h;
  fire('resize');
};
const focus = (el: unknown) => {
  const was = doc.activeElement;
  doc.activeElement = el;
  if (!el && was) fire('focusout', was);
};

beforeEach(() => {
  vi.useFakeTimers();
  on = {};
  vars = {};
  const listen = (k: string, f: Handler) => (on[k] ??= []).push(f);
  win = { innerWidth: 390, innerHeight: 800, addEventListener: listen };
  doc = { activeElement: null, documentElement: { style: { setProperty: (k: string, v: string) => (vars[k] = v) } }, addEventListener: listen };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('HTMLElement', El);
  vi.stubGlobal('HTMLInputElement', Input);
  vi.stubGlobal('HTMLTextAreaElement', class extends El {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('watchAppHeight', () => {
  it('keeps the height while typing and takes the window again once the keyboard has gone', async () => {
    const { watchAppHeight } = await import('./appHeight');
    watchAppHeight();
    expect(vars['--app-h']).toBe('800px');

    focus(new Input());
    // The keyboard sliding up shrinks the window step by step: the page keeps its height.
    resize(390, 700);
    resize(390, 500);
    expect(vars['--app-h']).toBe('800px');
    // Turning the phone while typing is a new window.
    resize(800, 390);
    expect(vars['--app-h']).toBe('390px');
    resize(390, 800);
    expect(vars['--app-h']).toBe('800px');

    resize(390, 500);
    focus(null);
    // The keyboard still closing just after the field let go: no shrink.
    resize(390, 600);
    expect(vars['--app-h']).toBe('800px');
    vi.advanceTimersByTime(2000);
    // A really smaller window (no field for a while) counts.
    resize(390, 650);
    expect(vars['--app-h']).toBe('650px');
  });

  it('ignores a checkbox: only text fields bring up a keyboard', async () => {
    const { watchAppHeight } = await import('./appHeight');
    watchAppHeight();
    focus(new Input('checkbox'));
    resize(390, 700);
    expect(vars['--app-h']).toBe('700px');
  });
});
