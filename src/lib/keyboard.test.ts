import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { closesKeyboard } from './keyboard';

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
