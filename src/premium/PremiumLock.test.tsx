import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Locked } from './PremiumLock';

describe('Locked', () => {
  it('shows a free user the feature, muted, with the lock, as a button that explains it', () => {
    const out = renderToStaticMarkup(<Locked feature="pub-quiz.all" locked className="chip" label="Hard">Hard</Locked>);
    expect(out).toMatch(/^<button type="button" class="chip premium-locked" aria-label="Hard\. Premium feature, locked\. Tap to learn more\.">/);
    expect(out).toContain('<span class="premium-muted">Hard</span>');
    expect(out).toContain('premium-badge');
  });

  it('shows the owner the feature as it is: no lock, no upgrade prompt', () => {
    const out = renderToStaticMarkup(<Locked feature="pub-quiz.all" locked={false} className="chip"><span>Hard</span></Locked>);
    expect(out).toBe('<span>Hard</span>');
  });

  it('puts the lock after the label on pills and links, never over it', () => {
    const css = readFileSync(join(__dirname, '../styles/premium.css'), 'utf8');
    const rule = css.slice(css.indexOf('.chip.premium-locked > .premium-badge'));
    const body = rule.slice(rule.indexOf('{'), rule.indexOf('}'));
    const selectors = rule.slice(0, rule.indexOf('{'));
    for (const sel of ['.chip', '.nf-pill', '.text-btn', '.big-btn']) expect(selectors).toContain(`${sel}.premium-locked > .premium-badge`);
    expect(body).toContain('position: static');
  });
});
