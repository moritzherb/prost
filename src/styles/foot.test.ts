import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* The owner's rule: every button at the bottom of a game stands where its Start game button stood, and is as high (60px, .big-btn-xl). */
const css = readFileSync(join(__dirname, 'global.css'), 'utf8').replace(/\/\*[^]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, to, what]) => ({ to: to.replace(/\s+/g, ' ').trim(), what }));
const of = (to: string) => rules.filter((r) => r.to === to).map((r) => r.what);

describe('the buttons at the bottom of a game', () => {
  it('are as high as the start button, in every game’s own button row', () => {
    const shared = rules.find((r) => /^\.play-screen :is\(.*\) \.big-btn/.test(r.to) && /min-height: var\(--foot-btn\)/.test(r.what));
    expect(shared).toBeDefined();
    for (const row of ['sticky-action', 'bd-foot', 'pq-judge', 'pq-master-foot', 'pl-actions', 'ar-actions', 'hr-actions', 'vr-actions', 'vt-next', 'ph-choices', 'sol-foot']) expect(shared!.to).toContain(`.${row}`);
    expect(css).toMatch(/--foot-btn: 60px;/);
    expect(of('.big-btn-xl')[0]).toContain('min-height: 60px');
  });

  it('have that room kept while they are away, so nothing over them moves', () => {
    expect(of('.mx-slot')[0]).toContain('height: var(--foot-btn)');
    expect(of('.vr-actions')[0]).toContain('height: var(--foot-btn)');
    expect(of('.pl-turn-actions')[0]).toContain('height: var(--foot-btn)');
    for (const to of ['.hr-turn-actions.with-pass', '.hr-turn-actions.with-pass.teach', '.hr-player .hr-turn-actions.with-pass.teach']) for (const what of of(to)) expect(what).toContain('2 * var(--foot-btn)');
    // Fool: also on a short phone.
    expect([...css.matchAll(/--ar-actions: ([^;]+);/g)].map((x) => x[1])).toEqual(['var(--foot-btn)']);
    expect(of('.ar-actions .big-btn')).toEqual([]);
  });

  it('are not pushed off a short phone by what is over them (Dice Roulette’s glasses)', () => {
    const more = readFileSync(join(__dirname, 'newgames.css'), 'utf8');
    expect(more.match(/\.dr-cup \{([^}]*)\}/)![1]).toMatch(/width: min\(24vw, 96px, [^;]*var\(--app-h, 100dvh\)/);
  });

  it('stand on the start button’s line where the row is no .sticky-action', () => {
    expect(of('.sol-foot')[0]).toMatch(/align-items: flex-end;[^]*margin-bottom: calc\(-1 \* var\(--foot-gap\)\)/);
    // President's round end: one box deeper than the rule for the last thing on its screen looks.
    expect(rules.find((r) => r.to.split(/,\s*(?![^(]*\))/).includes('.screen.play-screen:not(.game-detail, .ended) .as-over > .sticky-action'))?.what).toContain('margin-bottom: calc(-20px - env(safe-area-inset-bottom))');
    // Mega Tic Tac Toe: out of the board's foot, which keeps its height, so the board doesn't move either.
    expect(of('.mt-foot > .end-actions')[0]).toMatch(/position: absolute;[^]*bottom: 0;/);
    expect(of('.sticky-action')[0]).toMatch(/padding: [^;]* calc\(2px \+ env\(safe-area-inset-bottom\)\);/);
  });
});
