import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAKE_FLASH_MS } from './Setup';

const read = (f: string) => readFileSync(join(__dirname, f), 'utf8');

describe('Party play screen', () => {
  it('takes the pawn over the bridge before it offers Roll again', () => {
    const card = read('FieldCard.tsx');
    const bridge = card.slice(card.indexOf('function BridgeCard'));
    // The roll on the card crosses first, then shows the result (and with it Roll again).
    expect(bridge.indexOf('await onCross()')).toBeGreaterThan(-1);
    expect(bridge.indexOf('await onCross()')).toBeLessThan(bridge.indexOf('setMade(ok)'));
    expect(bridge).toMatch(/then: 'again', crossed: true/);
    // Roll again then only rolls: the crossing isn't run a second time.
    expect(read('Play.tsx')).toMatch(/if \(f\.kind === 'bridge' && !o\.crossed\)/);
  });

  it('shows the Ace card (and each effect’s picture) in the chips at the top, never the picture’s name', () => {
    const play = read('Play.tsx');
    const chips = play.slice(play.indexOf('className="pt-effects"'), play.indexOf('</div>', play.indexOf('className="pt-effects"')));
    expect(chips).toContain('<FieldIcon icon={e.icon} />');
    expect(chips).not.toMatch(/<span aria-hidden>\{e\.icon\}<\/span>/);
  });

  it('opens the board editor right after the + card’s ring shows', () => {
    expect(MAKE_FLASH_MS).toBeLessThanOrEqual(150);
  });
});
