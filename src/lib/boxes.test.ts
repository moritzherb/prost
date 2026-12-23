import { describe, expect, it } from 'vitest';
import { BOX_SELECTOR, mayBringTable } from './boxes';

/** A stand-in element: `is` is what it matches itself, `has` what lies inside it. */
const el = (is = false, has = false) =>
  ({
    nodeType: 1,
    matches: (s: string) => s === BOX_SELECTOR && is,
    querySelector: (s: string) => (s === BOX_SELECTOR && has ? {} : null),
  }) as unknown as Element;
const text = { nodeType: 3 } as unknown as Node;
const added = (...nodes: Node[]) => ({ type: 'childList' as const, target: el(), addedNodes: nodes as unknown as NodeList });
const cls = (target: Element) => ({ type: 'attributes' as const, target, addedNodes: [] as unknown as NodeList });

describe('table sizes: when the page is looked through again', () => {
  it('skips what animations add and take away (the Hub’s trails, ripples, text)', () => {
    expect(mayBringTable(added(el(), el(), text))).toBe(false);
    expect(mayBringTable(added())).toBe(false);
    expect(mayBringTable(cls(el()))).toBe(false);
  });

  it('looks when a table comes, on its own or inside a screen, or a class makes one', () => {
    expect(mayBringTable(added(el(true)))).toBe(true);
    expect(mayBringTable(added(text, el(false, true)))).toBe(true);
    expect(mayBringTable(cls(el(true)))).toBe(true);
    // A class on a parent that makes a table of a child (`.hr-player .hr-felt`).
    expect(mayBringTable(cls(el(false, true)))).toBe(true);
  });
});
