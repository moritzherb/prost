import { act, type ReactNode } from 'react';
import { vi } from 'vitest';

/*
 * Just enough of a browser's DOM to run a screen in a test: React draws into it, taps and pointers
 * reach the handlers, effects and timers run. No layout (every box is 340 × 440 at the corner) and
 * no CSS. A test that imports this file gets it for the whole file.
 */

type Listener = { fn: (e: FakeEvent) => void; capture: boolean };
export interface FakeEvent {
  type: string;
  target: FakeNode | null;
  currentTarget: unknown;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
  timeStamp: number;
  [key: string]: unknown;
}

const HTML = 'http://www.w3.org/1999/xhtml';

class Target {
  listeners: Record<string, Listener[]> = {};
  addEventListener(type: string, fn: Listener['fn'], opts?: boolean | { capture?: boolean }) {
    (this.listeners[type] ??= []).push({ fn, capture: typeof opts === 'object' ? !!opts.capture : !!opts });
  }
  removeEventListener(type: string, fn: Listener['fn']) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l.fn !== fn);
  }
  hear(e: FakeEvent, capture: boolean) {
    e.currentTarget = this;
    for (const l of [...(this.listeners[e.type] ?? [])]) if (l.capture === capture) l.fn(e);
  }
}

export class FakeNode extends Target {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, unknown> = {
    getPropertyValue(k: string) {
      return (this as Record<string, unknown>)[k] ?? '';
    },
    setProperty(k: string, v: string) {
      (this as Record<string, unknown>)[k] = v;
    },
    removeProperty(k: string) {
      delete (this as Record<string, unknown>)[k];
    },
  };
  dataset: Record<string, string> = {};
  namespaceURI = HTML;
  value = '';
  checked = false;
  scrollLeft = 0;
  scrollTop = 0;
  scrollWidth = 0;
  scrollHeight = 0;
  clientWidth = 340;
  clientHeight = 440;
  offsetWidth = 340;
  offsetHeight = 440;
  offsetLeft = 0;
  offsetTop = 0;
  constructor(
    public nodeType: number,
    public nodeName: string,
    public data = '',
  ) {
    super();
  }
  get tagName() {
    return this.nodeName;
  }
  get localName() {
    return this.nodeName.toLowerCase();
  }
  get ownerDocument() {
    return document as unknown as FakeNode;
  }
  get parentElement() {
    return this.parentNode;
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get children() {
    return this.childNodes.filter((c) => c.nodeType === 1);
  }
  get lastElementChild() {
    return this.children[this.children.length - 1] ?? null;
  }
  private beside(by: number) {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + by] ?? null;
  }
  get nextSibling() {
    return this.beside(1);
  }
  get previousSibling() {
    return this.beside(-1);
  }
  get isConnected(): boolean {
    return (this as unknown) === document || (this.parentNode?.isConnected ?? false);
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(v: string) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    if (v) this.appendChild(new FakeNode(3, '#text', v));
  }
  get className() {
    return this.attrs.class ?? '';
  }
  set className(v: string) {
    this.attrs.class = v;
  }
  get classList() {
    const has = (c: string) => this.className.split(/\s+/).includes(c);
    return {
      contains: has,
      add: (c: string) => void (has(c) || (this.className = `${this.className} ${c}`.trim())),
      remove: (c: string) => void (this.className = this.className.split(/\s+/).filter((x) => x !== c).join(' ')),
      toggle: (c: string, on = !has(c)) => {
        this.classList[on ? 'add' : 'remove'](c);
        return on;
      },
    };
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
  }
  setAttributeNS(_: string, k: string, v: string) {
    this.setAttribute(k, v);
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  hasAttribute(k: string) {
    return k in this.attrs;
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
  }
  insertBefore(n: FakeNode, before: FakeNode | null) {
    n.parentNode?.removeChild(n);
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, n);
    n.parentNode = this;
    return n;
  }
  appendChild(n: FakeNode) {
    return this.insertBefore(n, null);
  }
  append(...all: FakeNode[]) {
    for (const n of all) this.appendChild(n);
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  removeChild(n: FakeNode) {
    this.childNodes = this.childNodes.filter((c) => c !== n);
    n.parentNode = null;
    return n;
  }
  cloneNode(deep = false): FakeNode {
    const c = new FakeNode(this.nodeType, this.nodeName, this.data);
    Object.assign(c.attrs, this.attrs);
    Object.assign(c.style, this.style);
    Object.assign(c.dataset, this.dataset);
    if (deep) c.append(...this.childNodes.map((n) => n.cloneNode(true)));
    return c;
  }
  contains(n: FakeNode | null): boolean {
    return !!n && (n === this || this.contains(n.parentNode));
  }
  all(): FakeNode[] {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  matches(sel: string) {
    return sel.split(',').some((one) => {
      const s = one.trim();
      const data = s.match(/^\[([\w-]+)\]$/);
      if (data) return this.hasAttribute(data[1]);
      const [tag, ...classes] = s.split('.');
      return (!tag || this.localName === tag) && classes.every((c) => this.classList.contains(c)) && (!!tag || classes.length > 0);
    });
  }
  querySelectorAll(sel: string) {
    return this.all().filter((n) => n.matches(sel));
  }
  querySelector(sel: string) {
    return this.querySelectorAll(sel)[0] ?? null;
  }
  closest(sel: string): FakeNode | null {
    return this.nodeType === 1 && this.matches(sel) ? this : (this.parentNode?.closest(sel) ?? null);
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 340, bottom: 440, width: 340, height: 440, x: 0, y: 0 };
  }
  getContext() {
    return null;
  }
  animate() {
    return { cancel() {}, finished: Promise.resolve() };
  }
  focus(_?: FocusOptions) {}
  blur() {}
  /** (Smoothly takes time: a test says itself how far it has got.) */
  scrollTo(to?: ScrollToOptions) {
    if (to?.behavior === 'smooth') return;
    this.scrollLeft = to?.left ?? this.scrollLeft;
    this.scrollTop = to?.top ?? this.scrollTop;
  }
  scrollBy(_: ScrollToOptions) {}
  scrollIntoView() {}
  setPointerCapture() {}
  releasePointerCapture() {}
}

const el = (name: string, ns = HTML) => {
  const n = new FakeNode(1, ns === HTML ? name.toUpperCase() : name);
  n.namespaceURI = ns;
  return n;
};

const doc = Object.assign(new FakeNode(9, '#document'), {
  createElement: (name: string) => el(name),
  createElementNS: (ns: string, name: string) => el(name, ns),
  createTextNode: (s: string) => new FakeNode(3, '#text', s),
  createComment: (s: string) => new FakeNode(8, '#comment', s),
  getElementById: (id: string): FakeNode | null => (document as unknown as FakeNode).all().find((n) => n.getAttribute('id') === id) ?? null,
  documentElement: el('html'),
  body: el('body'),
  head: el('head'),
  activeElement: null,
  visibilityState: 'visible',
});
const win = new Target();
const store = new Map<string, string>();
class Watcher {
  observe() {}
  unobserve() {}
  disconnect() {}
}
for (const [k, v] of Object.entries({
  document: doc,
  window: globalThis,
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
  },
  location: { hash: '', search: '', pathname: '/', href: 'http://test/', origin: 'http://test' },
  history: { state: null, length: 1, pushState() {}, replaceState() {}, back() {} },
  HTMLElement: FakeNode,
  HTMLIFrameElement: class {},
  Element: FakeNode,
  Node: FakeNode,
  ResizeObserver: Watcher,
  MutationObserver: Watcher,
  IntersectionObserver: Watcher,
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  getComputedStyle: () => ({ getPropertyValue: () => '', opacity: '1', transform: 'none', backgroundColor: 'rgba(0, 0, 0, 0)', paddingBottom: '0px' }),
  addEventListener: win.addEventListener.bind(win),
  removeEventListener: win.removeEventListener.bind(win),
  dispatchEvent: () => true,
  requestAnimationFrame: (fn: (t: number) => void) => setTimeout(() => fn(performance.now()), 16),
  cancelAnimationFrame: (id: number) => clearTimeout(id),
  getSelection: () => null,
  scrollTo() {},
  scrollBy() {},
  innerWidth: 390,
  innerHeight: 844,
  scrollX: 0,
  scrollY: 0,
  devicePixelRatio: 3,
  IS_REACT_ACT_ENVIRONMENT: true,
}))
  Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
doc.appendChild(doc.documentElement);
doc.documentElement.appendChild(doc.head);
doc.documentElement.appendChild(doc.body);
Object.assign(doc, { defaultView: globalThis });

/** The phone's storage, as the app sees it. */
export const phone = store;

/** Sends an event the way the browser does: down to the target, then up again. */
export function fire(target: FakeNode, type: string, more: Record<string, unknown> = {}) {
  let stopped = false;
  const e: FakeEvent = {
    type,
    target,
    currentTarget: null,
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    timeStamp: performance.now(),
    changedTouches: [],
    preventDefault: () => void (e.defaultPrevented = true),
    stopPropagation: () => void (stopped = true),
    ...more,
  };
  const path: Target[] = [];
  for (let n: FakeNode | null = target; n; n = n.parentNode) path.push(n);
  path.push(win);
  act(() => {
    for (const n of [...path].reverse()) if (!stopped) n.hear(e, true);
    for (const n of path) if (!stopped) n.hear(e, false);
  });
  return e;
}

/** A screen on the phone: what it shows, and fingers for it. Call `vi.useFakeTimers()` first. */
export async function show(ui: ReactNode) {
  const { createRoot } = await import('react-dom/client');
  const box = el('div');
  doc.body.appendChild(box);
  const root = createRoot(box as unknown as HTMLElement);
  await act(async () => root.render(ui));
  const buttons = () => doc.body.querySelectorAll('button');
  const find = (label: string | RegExp) =>
    buttons().find((b) => {
      const name = `${b.textContent}|${b.getAttribute('aria-label') ?? ''}`;
      return typeof label === 'string' ? name.split('|').includes(label) : label.test(name);
    });
  return {
    box,
    text: () => doc.body.textContent,
    find,
    has: (label: string | RegExp) => !!find(label),
    /** Taps a button (nothing happens on a disabled one, as in the browser). */
    tap(label: string | RegExp) {
      const b = find(label);
      if (!b) throw new Error(`no button ${label} in: ${doc.body.textContent}`);
      if (!b.hasAttribute('disabled')) fire(b, 'click');
    },
    wait: (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms))),
    render: (next: ReactNode) => act(async () => root.render(next)),
    async close() {
      await act(async () => root.unmount());
      doc.body.removeChild(box);
    },
  };
}
