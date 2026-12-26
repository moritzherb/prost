import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { setDevEntitlements } from '../premium/store';
import { AppProvider } from '../state/AppState';
import { show } from '../testDom';
import FoolRules, { cleanSetup as cleanFool } from './arschloch/RulesPanel';
import ClashRules, { cleanSetup as cleanClash } from './color-clash/RulesPanel';
import { CLASSIC_ARSCH } from './arschloch/premium';
import { CLASSIC_FTD } from './fuck-the-dealer/premium';
import DealerRules from './fuck-the-dealer/RulesPanel';
import RaceRules, { cleanSetup as cleanRace } from './horse-race/RulesPanel';
import KingsRules from './kings-cup/HouseRules';
import { CLASSIC_COUNTS } from './kings-cup/premium';
import { loadGame } from './lazy';
import PalaceRules, { cleanSetup as cleanPalace } from './palace/RulesPanel';
import PresidentRules, { cleanSetup as cleanPresident } from './president/RulesPanel';
import ErsRules, { cleanSetup as cleanErs } from './rat-screw/RulesPanel';
import { GAMES } from './registry';
import SpeedRules, { cleanSetup as cleanSpeed } from './speed/RulesPanel';
import ViererRules, { cleanSetup as cleanVierer } from './vierer/RulesPanel';

// Game screens load on demand (lazy.tsx): fetch them all first, as the info page does.
beforeAll(() => Promise.all(GAMES.map(loadGame)));

const players = ['Lena', 'Tom', 'Mia', 'Ben'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

/** A game's first screen (its setup) as a free user with four players sees it. */
function setupOf(id: string, n = 4) {
  const C = GAMES.find((g) => g.id === id)?.component;
  if (!C) throw new Error(`no local screen for ${id}`);
  return renderToStaticMarkup(
    <AppProvider>
      <C players={players.slice(0, n) as never} exit={() => {}} />
    </AppProvider>,
  );
}

describe('Pub Quiz setup', () => {
  it('has no list of what is free under the categories and question types', () => {
    const out = setupOf('pub-quiz');
    expect(out).not.toContain('Free: General knowledge');
    expect(out).toContain('Categories');
    // Hard and Impossible stay locked for a free user.
    expect(out).toMatch(/aria-label="Hard\. Premium feature, locked/);
    expect(out).toMatch(/aria-label="Impossible\. Premium feature, locked/);
  });
});

describe('Number Flip setup', () => {
  it('lists 4 players next to Classic and Survival last; the Premium modes stay locked', () => {
    const out = setupOf('number-flip');
    const names = [...out.matchAll(/class="nf-mode-name">([^<]+)</g)].map((m) => m[1]);
    expect(names).toEqual(['Classic', '4 players', 'Daily challenge', 'Time attack', 'Challenges', 'Survival']);
    for (const mode of ['Survival', 'Daily challenge', 'Time attack', 'Challenges']) expect(out).toMatch(new RegExp(`aria-label="${mode}\\. Premium feature, locked`));
  });
});

describe('Pigs setup', () => {
  it('offers the pigs look but not the table: the table is picked in the Collection', () => {
    const out = setupOf('schweinerei');
    expect(out).not.toContain('Pigs &amp; table');
    expect(out).not.toMatch(/>Table</);
  });
});

describe('Rulebreaker', () => {
  it('has no table row in the setup: the table is picked in the Collection', () => {
    const out = setupOf('klatschen');
    expect(out).not.toMatch(/>Table</);
    expect(out).toMatch(/aria-label="[^"]*\. Premium feature, locked/); // the deck stays Premium
  });

  it('paints its pop-art over the whole play screen when no table is picked', async () => {
    const root = document.documentElement;
    const Game = GAMES.find((g) => g.id === 'klatschen')!.component!;
    /** The page's ground once a game is on. */
    const ground = async () => {
      const s = await show(<AppProvider><Game players={players} exit={() => {}} /></AppProvider>);
      expect(root.style.getPropertyValue('--bg')).toBe('');
      s.tap('Let’s go');
      const color = root.style.getPropertyValue('--bg');
      await s.close();
      expect(root.style.getPropertyValue('--bg')).toBe('');
      return color;
    };
    expect(await ground()).toBe('#ff8b3d');
    root.dataset.table = 'felt';
    try {
      expect(await ground()).toBe('');
    } finally {
      delete root.dataset.table;
    }
    const css = readFileSync(join(__dirname, '../styles/global.css'), 'utf8');
    expect(css).toMatch(/html:not\(\[data-table\]\) \.play-screen \.kl-table \{\s*background: none;/);
  });
});

describe('rule sets of your own', () => {
  const premium = (ui: () => string) => {
    setDevEntitlements(['premium']);
    try {
      return ui();
    } finally {
      setDevEntitlements([]);
    }
  };
  const none = () => {};
  const shelf = /Nothing saved yet|Load a code/;
  // Taken out on the owner's wish: their settings stay, saving and loading them is gone.
  it.each([
    ['5000', () => setupOf('five-thousand')],
    ['Trash', () => setupOf('trash')],
    ['Color Clash', () => renderToStaticMarkup(<ClashRules setup={cleanClash(null)} onChange={none} />)],
    ['Speed', () => renderToStaticMarkup(<SpeedRules setup={cleanSpeed(null)} onChange={none} />)],
    ['Fool', () => renderToStaticMarkup(<FoolRules setup={cleanFool(null)} onChange={none} />)],
    ['Beat the Dealer', () => renderToStaticMarkup(<DealerRules rules={CLASSIC_FTD} onChange={none} />)],
    ['Max', () => setupOf('maexchen')],
    ['Palace', () => renderToStaticMarkup(<PalaceRules setup={cleanPalace(null)} onChange={none} />)],
    ['President', () => renderToStaticMarkup(<PresidentRules setup={cleanPresident(null)} onChange={none} />)],
    ['ERS', () => renderToStaticMarkup(<ErsRules setup={cleanErs(null)} onChange={none} />)],
    ['4er', () => renderToStaticMarkup(<ViererRules setup={cleanVierer(null)} onChange={none} />)],
    ['Horses', () => renderToStaticMarkup(<RaceRules setup={cleanRace(null)} onChange={none} />)],
  ])('%s has no shelf to save or load them', (_, ui) => {
    expect(premium(ui)).not.toMatch(shelf);
  });
  it('Kings Cup has only the shelf of its decks, and still a rule of your own for every card', async () => {
    setDevEntitlements(['premium']);
    const ui = await show(
      <AppProvider>
        <KingsRules open onClose={none} onCancel={none} setup={{ rules: {}, deck: CLASSIC_COUNTS }} onChange={none} />
      </AppProvider>,
    );
    try {
      expect(document.body.querySelectorAll('.preset-shelf').length).toBe(1);
      expect(document.body.querySelectorAll('.kc-rule-pick').length).toBe(13);
    } finally {
      await ui.close();
      setDevEntitlements([]);
    }
  });
  it('Rulebreaker still has its decks', () => expect(premium(() => setupOf('klatschen'))).toMatch(shelf));
});

describe('Back to the classic rules', () => {
  // Stays on the owner's wish, also where the rule sets beside it are gone: everything but the mode is reset.
  it.each([
    ['Fool', (change: (s: unknown) => void) => <FoolRules setup={{ rules: { ...CLASSIC_ARSCH, loser: 9, quadSips: 5, mode: 'double' } }} onChange={change} />, { rules: { ...CLASSIC_ARSCH, mode: 'double' } }],
    ['Beat the Dealer', (change: (s: unknown) => void) => <DealerRules rules={{ ...CLASSIC_FTD, misses: 5, scoring: 'points', mode: 'reverse' }} onChange={change} />, { ...CLASSIC_FTD, mode: 'reverse' }],
  ])('%s has it, and it keeps the mode', async (_, ui, classic) => {
    setDevEntitlements(['premium']);
    const change = vi.fn();
    const s = await show(<AppProvider>{ui(change)}</AppProvider>);
    try {
      s.tap('Back to the classic rules');
      expect(change).toHaveBeenLastCalledWith(classic);
    } finally {
      await s.close();
      setDevEntitlements([]);
    }
  });
});

describe('random picks', () => {
  // The grey box under the chips (who starts, the dealer, the rest's bets), the same in every setup.
  it.each([
    ['five-thousand', 'Pick random'],
    ['schweinerei', 'Pick random'],
    ['maexchen', 'Pick random'],
    ['bus-driver', 'Pick random Dealer'],
    ['horse-race', 'Random for the rest'],
    ['trash', 'Pick random Dealer'],
  ])('%s has one grey random button', (id, label) => {
    const out = setupOf(id, id === 'trash' ? 2 : 4);
    expect(out.match(/class="text-btn random-btn"[^>]*>([^<]+)</g)).toEqual([expect.stringContaining(`>${label}<`)]);
  });

  it('Trash picks the dealer from chips, as 5000 picks who starts', () => {
    const out = setupOf('trash', 2);
    expect(out).not.toContain('seg two');
    expect(out.match(/class="pick-chip( selected)?"/g)).toHaveLength(2);
    expect(out).toContain('pick-chip-badge">Dealer<');
  });
});

describe('Trash', () => {
  it('shows "Fits nowhere" in red', () => {
    const src = readFileSync(join(__dirname, 'trash/Trash.tsx'), 'utf8');
    expect(src).toMatch(/tr-status-text\$\{[^}]*kind === 'toss' \? ' toss'/);
    const css = readFileSync(join(__dirname, '../styles/global.css'), 'utf8');
    expect(css).toMatch(/\.tr-status-text\.toss \{\s*color: var\(--bad-ink\);/);
  });
});

describe('Tic Tac Toe', () => {
  it('shows Swap X and O as a grey box button', () => {
    expect(setupOf('mega-ttt')).toMatch(/class="text-btn box-btn mt-pick-swap"[^>]*>Swap X and O</);
  });
  it('keeps Board & rules in the bar next to the X (until the first move), not under the board', () => {
    const src = readFileSync(join(__dirname, 'mega-ttt/MegaTicTacToe.tsx'), 'utf8');
    expect(src).toMatch(/useBarButton\('options', !g\.winner && g\.moves <= first \? \{ label: t\('Board & rules'\)/);
    expect(src).not.toContain('className="text-btn nf-looks"');
  });
});

describe('Beat the Deck modes sheet', () => {
  it('has the Played cards switch above the 5, 9 or 12 places', () => {
    // The sheet only renders once opened from the bar, so the order is read from the screen's source.
    const src = readFileSync(join(__dirname, 'beat-the-deck/BeatTheDeck.tsx'), 'utf8');
    const played = src.indexOf("t('Played cards button')");
    const places = src.indexOf("t('Difficulty')");
    expect(played).toBeGreaterThan(0);
    expect(places).toBeGreaterThan(0);
    expect(played).toBeLessThan(places);
  });
});
