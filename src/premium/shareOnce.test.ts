import { describe, expect, it } from 'vitest';
import { shareOnce } from './shareOnce';

describe('shareOnce', () => {
  it('a double tap makes one request and one code', async () => {
    let calls = 0;
    let finish!: (code: string) => void;
    const share = shareOnce(() => (calls++, new Promise<string>((ok) => (finish = ok))), (p: { name: string }) => p.name);
    const a = share({ name: 'x' });
    const b = share({ name: 'x' });
    finish('ABC123');
    expect(await a).toBe('ABC123');
    expect(await b).toBe('ABC123');
    expect(calls).toBe(1);
    // Shared again later: asks the server again (an old code may have been deleted).
    const c = share({ name: 'x' });
    finish('DEF456');
    expect(await c).toBe('DEF456');
    expect(calls).toBe(2);
  });

  it('other content gets its own code; a failed share can be tried again', async () => {
    let n = 0;
    const share = shareOnce(async (p: string) => {
      n++;
      if (p === 'bad' && n === 1) throw new Error('offline');
      return `${p}-${n}`;
    }, String);
    await expect(share('bad')).rejects.toThrow('offline');
    expect(await share('bad')).toBe('bad-2');
    expect(await share('other')).toBe('other-3');
  });
});
