import { describe, expect, it } from 'vitest';
import { cleanCatalog } from './shop';

describe('cleanCatalog', () => {
  it('reads the server catalogue', () => {
    expect(
      cleanCatalog({
        items: [{ id: 'frame-gold', category: 'frame', price: 250 }],
        prices: { frame: 250, full_theme: 1800 },
      }),
    ).toEqual({ items: [{ id: 'frame-gold', category: 'frame', price: 250 }], prices: { frame: 250, full_theme: 1800 } });
  });

  it('drops items without a usable id or price, and refuses what is not a catalogue', () => {
    expect(cleanCatalog(null)).toBeNull();
    expect(cleanCatalog({ items: 'x' })).toBeNull();
    expect(
      cleanCatalog({
        items: [
          { id: 'Bad Id', category: 'frame', price: 250 },
          { id: 'free', category: 'frame', price: 0 },
          { id: 'half', category: 'frame', price: 1.5 },
          { id: 'cheap', category: 'frame', price: '1' },
          { id: 'ok', category: 'avatar', price: 400 },
          null,
        ],
        prices: { frame: -1, avatar: 400 },
      }),
    ).toEqual({ items: [{ id: 'ok', category: 'avatar', price: 400 }], prices: { avatar: 400 } });
  });
});
