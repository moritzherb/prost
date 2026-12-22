import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

// macOS ignores case in file names: './Stats' (Stats.tsx) loads stats.ts there, and only there the build breaks.
it('has no two modules whose names differ only in case', () => {
  const modules = ['src', 'mobile/src'].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => `${dir}/${f.replace(/\.tsx?$/, '')}`),
  );
  const seen = new Map<string, string>();
  const clashes = modules.filter((m) => {
    const other = seen.get(m.toLowerCase());
    seen.set(m.toLowerCase(), m);
    return other !== undefined && other !== m;
  });
  expect(modules.length).toBeGreaterThan(100);
  expect(clashes).toEqual([]);
});
