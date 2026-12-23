import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { show } from '../testDom';
import WhoStarts from './WhoStarts';

afterEach(() => void vi.useRealTimers());

const players = [
  { id: 'a', name: 'Lena', color: '#ffd23f' },
  { id: 'b', name: 'Tom', color: '#6cb6ff' },
];

describe('Who starts', () => {
  it('marks the one who starts and offers a random pick', () => {
    const html = renderToStaticMarkup(<WhoStarts players={players} starterId="b" onPick={() => {}} lead="Then the cup goes round." />);
    expect(html).toContain('Who starts?');
    expect(html).toContain('Then the cup goes round.');
    expect(html.match(/pick-chip selected/g)).toHaveLength(1);
    expect(html).toContain('Pick random');
  });

  it('in teams shows each chip’s team instead, and what the game puts under them', () => {
    const html = renderToStaticMarkup(
      <WhoStarts players={players} starterId="a" onPick={() => {}} team={(_, i) => ({ color: '#111', label: `Team ${i + 1}`, onTap: () => {} })} below={<b>Starts: Lena</b>} />,
    );
    expect(html).not.toContain('selected');
    expect(html.match(/pick-chip teamed/g)).toHaveLength(2);
    expect(html).toContain('Team 2');
    expect(html).toContain('Starts: Lena');
    expect(html).not.toContain('Pick random');
  });

  it('runs a light round the chips before it lands, just as long with twenty of them', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    for (const n of [2, 20]) {
      const onPick = vi.fn();
      const s = await show(<WhoStarts players={Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `P${i}`, color: '#111' }))} starterId="0" onPick={onPick} />);
      const lit = () => s.box.all().findIndex((x) => /pick-chip selected/.test(x.className));
      s.tap('Pick random');
      expect(onPick).toHaveBeenCalledOnce();
      const seen = new Set<number>();
      let ms = 0;
      for (; !s.box.all().some((x) => /landed/.test(x.className)); ms += 50) {
        if (ms > 5000) throw new Error('never landed');
        seen.add(lit());
        await s.wait(50);
      }
      expect(seen.size).toBeGreaterThan(1);
      expect(ms).toBeGreaterThan(1500);
      expect(ms).toBeLessThan(3500);
      await s.close();
    }
  });
});
