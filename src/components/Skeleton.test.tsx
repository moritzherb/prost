import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Skeleton, SkeletonList, SkeletonText } from './Skeleton';

describe('skeletons', () => {
  it('hides placeholders from screen readers and offers nothing to tap', () => {
    const html = renderToStaticMarkup(<SkeletonList rows={2} />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Loading…');
    expect(html).not.toMatch(/<(button|a|input)\b/);
    expect(html.match(/class="skel-row" aria-hidden="true"/g)).toHaveLength(2);
  });

  it('ends a paragraph on a shorter line', () => {
    const html = renderToStaticMarkup(<SkeletonText lines={3} />);
    expect(html.match(/class="skel"/g)).toHaveLength(3);
    expect(html).toContain('width:60%');
  });

  it('draws a round face', () => {
    expect(renderToStaticMarkup(<Skeleton round width="34px" height="34px" />)).toContain('skel skel-round');
  });

  it('appears late, stills under reduced motion, and uses theme tokens', () => {
    const css = readFileSync(join(__dirname, '../styles/global.css'), 'utf8');
    const rule = css.slice(css.indexOf('.skel {'), css.indexOf('.skel-round'));
    // backwards: hidden through the 180ms delay, and the animation ends after (no layer kept).
    expect(rule).toMatch(/skel-in [^,]* 180ms backwards/);
    expect(rule).toContain('var(--surface-2)');
    expect(rule).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\/\*[^*]*\*\/\s*\.skel \{\s*animation: skel-in 0s 180ms backwards;/);
  });
});
