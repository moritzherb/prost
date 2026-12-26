import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, fire } from '../testDom';
import { closesKeyboard, endTyping, watchKeyboard, showOverKeyboard } from './keyboard';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith('.tsx') && !f.name.includes('.test.') ? [join(dir, f.name)] : []));

/** Every tag with this name in a file, from its < to its own > (braces and quotes in between are skipped). */
function tags(src: string): string[] {
  return [...src.matchAll(/<(?:input|textarea)\b/g)].map((m) => {
    let depth = 0;
    let quote = '';
    let i = m.index;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) quote = c === quote ? '' : quote;
      else if (c === '"' || c === '`' || (c === "'" && depth)) quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && !depth) break;
    }
    return src.slice(m.index, i + 1);
  });
}

describe('the keyboard’s own key', () => {
  it('says what it does on every field (without a label it is a return arrow that closes nothing)', () => {
    const bare = files('src').flatMap((f) => tags(readFileSync(f, 'utf8')).filter((x) => !/type="(file|range|checkbox|radio)"/.test(x) && !/enterKeyHint=/.test(x)).map((x) => `${f}: ${x.slice(0, 70)}`));
    expect(bare).toEqual([]);
  });

  it('is there on every field: the iPhone’s number pad has none', () => {
    expect(files('src').filter((f) => /inputMode="(numeric|decimal|tel)"/.test(readFileSync(f, 'utf8')))).toEqual([]);
  });

  const press = (el: object, over: object = {}) => {
    const e = { key: 'Enter', defaultPrevented: false, isComposing: false, preventDefault: vi.fn(), ...over };
    return { closes: closesKeyboard(e as never, { value: 'x', form: null, ...el } as never), e };
  };

  it('closes the keyboard, also in a field of several lines', () => {
    expect(press({}).closes).toBe(true);
    expect(press({}).e.preventDefault).not.toHaveBeenCalled();
  });

  it('leaves other keys, a game that handles it itself, and words being composed alone', () => {
    expect(press({}, { key: 'a' }).closes).toBe(false);
    expect(press({}, { defaultPrevented: true }).closes).toBe(false);
    expect(press({}, { isComposing: true }).closes).toBe(false);
  });

  it('sends a form, and closes the keyboard only when there is nothing to send', () => {
    expect(press({ form: {} }).closes).toBe(false);
    expect(press({ form: {}, value: ' ' }).closes).toBe(true);
    // Several lines (a story): Enter would only break the line there.
    expect(press({ form: {}, tagName: 'TEXTAREA' }).closes).toBe(true);
  });
});

/* An iPhone of 844 px whose keyboard leaves 500 of them: it lies over the page and lets the finger pan the picture under it. */
describe('a page while someone writes', () => {
  const doc = document as unknown as FakeNode & { activeElement: FakeNode | null; body: FakeNode; documentElement: FakeNode };
  const html = doc.documentElement;
  const vv = Object.assign(new FakeNode(0, 'vv'), { height: 844, scale: 1, offsetTop: 0 });
  let page: FakeNode;
  let head: FakeNode;
  let field: FakeNode;
  let button: FakeNode;
  let scrollTo: ReturnType<typeof vi.fn>;

  const at = (n: FakeNode, top: number, bottom: number) => {
    n.getBoundingClientRect = () => ({ left: 0, right: 340, width: 340, x: 0, y: top, top, bottom, height: bottom - top });
  };
  const add = (to: FakeNode, tag: string, over: Partial<FakeNode> & { className?: string } = {}) => {
    const n = document.createElement(tag) as unknown as FakeNode;
    Object.assign(n, tag === 'input' ? { type: 'text', focus: () => focus(n), blur: () => blur() } : {}, over);
    to.appendChild(n);
    return n;
  };
  const blur = () => {
    const was = doc.activeElement;
    doc.activeElement = null;
    if (was) fire(was, 'focusout');
  };
  const focus = (n: FakeNode) => {
    blur();
    doc.activeElement = n;
    fire(n, 'focusin');
  };
  const keyboard = (left: number) => {
    vv.height = left;
    fire(vv, 'resize');
    vi.advanceTimersByTime(40);
  };
  const touch = (n: FakeNode, type: string, x = 0, y = 0) => fire(n, type, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
  /** Whether a drag over it still scrolls anything. */
  const drags = (n: FakeNode, dx: number, dy: number) => {
    touch(n, 'touchstart', 100, 100);
    return !touch(n, 'touchmove', 100 + dx, 100 + dy).defaultPrevented;
  };
  const room = (n: FakeNode) => (n.style['--kb'] as string | undefined) ?? '0px';

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    scrollTo = vi.fn();
    Object.assign(window, { visualViewport: vv, scrollTo, scrollY: 0, innerHeight: 844 });
    vi.stubGlobal('HTMLInputElement', class { static [Symbol.hasInstance] = (n: FakeNode) => n?.localName === 'input'; });
    vi.stubGlobal('HTMLTextAreaElement', class {});
    vi.stubGlobal('getComputedStyle', (n: FakeNode) => ({ overflowX: 'visible', overflowY: 'visible', position: 'static', ...(n as unknown as { css?: object }).css }));
    page = add(doc.body, 'div', { css: { overflowY: 'auto' }, scrollHeight: 844, clientHeight: 844 } as never);
    page.setAttribute('id', 'root');
    page.scrollBy = vi.fn();
    at(page, 0, 844);
    head = add(page, 'div', { className: 'screen-head' });
    at(head, 0, 110);
    field = add(page, 'input');
    at(field, 200, 250);
    button = add(page, 'button');
    vv.height = 844;
    watchKeyboard();
  });
  afterEach(() => {
    endTyping();
    page.remove();
    for (const n of [doc, vv]) n.listeners = {};
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('scrolls inside itself, from where it was, so its bars never leave with the picture', () => {
    Object.assign(window, { scrollY: 300 });
    focus(field);
    expect(html.classList.contains('kb-open')).toBe(true);
    expect(page.scrollTop).toBe(300);
    // The phone pans the picture under the keyboard anyway: put back at once.
    vv.offsetTop = 120;
    fire(vv, 'scroll');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    vv.offsetTop = 0;
    page.scrollTop = 340;
    blur();
    vi.advanceTimersByTime(100);
    expect(html.classList.contains('kb-open')).toBe(false);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 340);
  });

  it('that fits the screen stands still: no drag moves it', () => {
    focus(field);
    keyboard(500);
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(room(page)).toBe('0px');
    expect(drags(button, 0, -80)).toBe(false);
    expect(drags(field, 0, -80)).toBe(false);
  });

  it('keeps what scrolls: a list up and down, a strip sideways, a slider', () => {
    const list = add(page, 'div', { css: { overflowY: 'auto' }, scrollHeight: 900, clientHeight: 300 } as never);
    const strip = add(page, 'div', { css: { overflowX: 'auto', overflowY: 'auto' }, scrollWidth: 900, clientWidth: 300 } as never);
    const slider = add(page, 'input', { type: 'range' } as never);
    focus(field);
    expect(drags(add(list, 'button'), 0, -80)).toBe(true);
    expect(drags(add(strip, 'button'), -80, 0)).toBe(true);
    expect(drags(add(strip, 'button'), 0, -80)).toBe(false);
    expect(drags(slider, 40, 0)).toBe(true);
  });

  it('lifts only what is under the keyboard, just far enough', () => {
    at(field, 600, 650);
    focus(field);
    keyboard(500);
    expect(room(page)).toBe('344px');
    expect((page.scrollBy as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0].top).toBe(650 + 16 - 500);
  });

  it('that scrolls can still be scrolled to its end above the keyboard', () => {
    page.scrollHeight = 1500;
    focus(field);
    keyboard(500);
    expect(room(page)).toBe('344px');
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(drags(button, 0, -80)).toBe(true);
  });

  it('of a game stands still, also one longer than the screen; a list in it scrolls', () => {
    page.scrollHeight = 1500;
    const game = add(page, 'div', { className: 'screen play-screen' });
    const own = add(game, 'input');
    at(own, 200, 250);
    const list = add(game, 'div', { css: { overflowY: 'auto' }, scrollHeight: 900, clientHeight: 300 } as never);
    focus(own);
    keyboard(500);
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(drags(add(game, 'button'), 0, -80)).toBe(false);
    expect(drags(own, 0, -80)).toBe(false);
    expect(drags(add(list, 'button'), 0, -80)).toBe(true);
  });

  it('with a field that must stand still moves for nothing', () => {
    const note = add(page, 'div');
    note.setAttribute('data-still', '');
    page.scrollHeight = 1500;
    const own = add(note, 'input');
    at(own, 600, 650);
    focus(own);
    keyboard(500);
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(drags(own, 0, -80)).toBe(false);
  });

  it('a player added at the end of a list comes up over it, and only when it lies behind it', () => {
    const still = add(page, 'div');
    still.setAttribute('data-still', '');
    const own = add(still, 'input');
    at(own, 200, 250);
    const list = add(still, 'ul', { scrollBy: vi.fn() } as never);
    at(list, 290, 640);
    const last = add(list, 'li');
    focus(own);
    keyboard(500);
    expect(room(list)).toBe('0px');
    at(last, 400, 440);
    showOverKeyboard(last as unknown as HTMLElement, list as unknown as HTMLElement);
    expect(list.scrollBy).not.toHaveBeenCalled();
    at(last, 490, 530);
    showOverKeyboard(last as unknown as HTMLElement, list as unknown as HTMLElement);
    expect(room(list)).toBe('140px');
    expect((list.scrollBy as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0].top).toBe(530 + 16 - 500);
    expect(page.scrollBy).not.toHaveBeenCalled();
    blur();
    vi.advanceTimersByTime(100);
    expect(room(list)).toBe('0px');
  });

  /** A box for writing in the middle of the screen (RuleNote.tsx), 290 to 556 px, under a bar of 70. */
  const middle = () => {
    const over = add(page, 'div', { css: { paddingTop: '70px' } } as never);
    over.setAttribute('data-still', '');
    const box = add(over, 'section', { offsetTop: 290, offsetHeight: 266 } as never);
    box.setAttribute('data-lift', '');
    const own = add(box, 'input');
    at(own, 420, 445);
    return { box, own, up: () => (box.style.transform as string | undefined) ?? '' };
  };

  it('a box in the middle goes up just out of the keyboard’s way, and back with it; nothing else moves', () => {
    const { own, up } = middle();
    page.scrollHeight = 1500;
    focus(own);
    expect(up()).toBe('');
    keyboard(500);
    expect(up()).toBe(`translateY(-${556 + 16 - 500}px)`);
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(room(page)).toBe('0px');
    expect(drags(own, 0, -80)).toBe(false);
    // The keyboard put away with the phone's own button, the field still chosen.
    keyboard(844);
    expect(up()).toBe('');
    keyboard(500);
    blur();
    vi.advanceTimersByTime(100);
    expect(up()).toBe('');
  });

  it('a search at the bottom goes up on the keyboard, and its results scroll to their end above both', () => {
    const bar = add(page, 'label', { offsetTop: 760, offsetHeight: 48 } as never);
    bar.setAttribute('data-lift', '');
    const own = add(bar, 'input');
    at(own, 772, 796);
    page.scrollHeight = 1500;
    focus(own);
    keyboard(500);
    expect(bar.style.transform).toBe(`translateY(-${760 + 48 + 16 - 500}px)`);
    expect(room(page)).toBe('344px');
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(drags(button, 0, -80)).toBe(true);
    // It stays on the keyboard, also when that gets lower (emoji, then letters again).
    keyboard(540);
    expect(bar.style.transform).toBe(`translateY(-${760 + 48 + 16 - 540}px)`);
    blur();
    vi.advanceTimersByTime(100);
    expect(bar.style.transform).toBe('');
    expect(room(page)).toBe('0px');
  });

  it('a search in the bar on top stands still, and so does the page under it', () => {
    const bar = add(head, 'label', { offsetTop: 8, offsetHeight: 56 } as never);
    bar.setAttribute('data-lift', '');
    const own = add(bar, 'input');
    at(own, 20, 44);
    page.scrollHeight = 1500;
    focus(own);
    keyboard(500);
    expect(bar.style.transform).toBe('');
    expect(room(page)).toBe('344px');
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(drags(button, 0, -80)).toBe(true);
  });

  it('a box in the middle goes no further than the bar', () => {
    const { own, up } = middle();
    focus(own);
    keyboard(300);
    expect(up()).toBe(`translateY(-${290 - 70}px)`);
  });

  it('a box in the middle that went up a little too far for the keyboard stays: no way down again', () => {
    const { own, up } = middle();
    focus(own);
    keyboard(500);
    const first = up();
    keyboard(520);
    expect(up()).toBe(first);
    keyboard(480);
    expect(up()).toBe(`translateY(-${556 + 16 - 480}px)`);
  });

  it('the keyboard’s height is known at the next start of the app: a box goes to its place at once', async () => {
    focus(field);
    keyboard(500);
    blur();
    vi.advanceTimersByTime(100);
    // The app started anew.
    for (const n of [doc, vv]) n.listeners = {};
    vv.height = 844;
    vi.resetModules();
    const anew = await import('./keyboard');
    anew.watchKeyboard();
    const { own, up } = middle();
    touch(own, 'touchend');
    focus(own);
    expect(up()).toBe(`translateY(-${556 + 16 - 500}px)`);
    anew.endTyping();
    // This phone's keyboard: not for the backup or the person's other phones.
    const { PHONE_ONLY } = await import('../net/cloud');
    expect(PHONE_ONLY.has('prost:keyboard-height')).toBe(true);
  });

  it('a tap beside the line, on the field around it, is one on the field', () => {
    const { box, own } = middle();
    at(own, 520, 545);
    const label = add(box, 'label', { control: own } as never);
    const text = add(label, 'span');
    const chosen = vi.spyOn(own, 'focus');
    touch(text, 'touchstart', 50, 530);
    expect(touch(text, 'touchend').defaultPrevented).toBe(true);
    expect(chosen).toHaveBeenCalledWith({ preventScroll: true });
    // A button in it is still a button.
    blur();
    const clear = add(label, 'button');
    touch(clear, 'touchstart', 50, 530);
    expect(touch(clear, 'touchend').defaultPrevented).toBe(false);
  });

  it('a tapped field the keyboard will cover gets the focus without the phone moving the page', () => {
    at(field, 600, 650);
    const own = vi.spyOn(field, 'focus');
    touch(field, 'touchstart', 50, 620);
    expect(touch(field, 'touchend').defaultPrevented).toBe(true);
    expect(own).toHaveBeenCalledWith({ preventScroll: true });
    // Lifted right away, with the keyboard: how high it gets is guessed the first time.
    expect(page.scrollBy).toHaveBeenCalled();
  });

  it('so does one in plain sight: an iPhone would slide the whole picture to put it in the middle', () => {
    const own = vi.spyOn(field, 'focus');
    touch(field, 'touchstart', 50, 220);
    expect(touch(field, 'touchend').defaultPrevented).toBe(true);
    expect(own).toHaveBeenCalledWith({ preventScroll: true });
    expect(page.scrollBy).not.toHaveBeenCalled();
    // Chosen already, a tap places the cursor: the phone's.
    touch(field, 'touchstart', 50, 220);
    expect(touch(field, 'touchend').defaultPrevented).toBe(false);
  });

  it('leaves a drag that starts on a field to the phone', () => {
    touch(field, 'touchstart', 50, 620);
    touch(field, 'touchmove', 50, 500);
    expect(touch(field, 'touchend').defaultPrevented).toBe(false);
  });

  it('the first keyboard is not guessed too high: a field well over it does not move', () => {
    at(field, 430, 480);
    touch(field, 'touchstart', 50, 450);
    touch(field, 'touchend');
    expect(page.scrollBy).not.toHaveBeenCalled();
    expect(room(page)).toBe('0px');
  });

  it('a sheet keeps its size and place, its text scrolls', () => {
    const sheet = add(doc.body, 'div', { className: 'sheet', css: { height: '420.4px' } } as never);
    const body = add(sheet, 'div', { className: 'sheet-body', css: { overflowY: 'auto' }, scrollHeight: 300, clientHeight: 300 } as never);
    body.scrollBy = vi.fn();
    at(body, 270, 570);
    const own = add(body, 'input');
    at(own, 480, 530);
    focus(own);
    keyboard(500);
    expect(sheet.style.height).toBe('420.4px');
    expect(room(body)).toBe('70px');
    expect(body.scrollBy).toHaveBeenCalled();
    blur();
    vi.advanceTimersByTime(100);
    expect(sheet.style.height).toBe('');
    expect(room(body)).toBe('0px');
    sheet.remove();
  });

  it('is let go when the field went with its screen', () => {
    focus(field);
    keyboard(500);
    doc.activeElement = doc.body;
    keyboard(844);
    expect(html.classList.contains('kb-open')).toBe(false);
  });
});
