import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import NextName from '../../components/NextName';
import Sheet from '../../components/Sheet';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { shuffle } from '../../lib/random';
import { useCrewButton, usePlaying, useTurnBubble } from '../../lib/turn';
import { useApp } from '../../state/AppState';
import type { GameProps } from '../types';
import { GLASS_ID, STANDING_RULES, type TaskCard } from './cards';
import { load, save } from '../../lib/storage';
import { unlocked, type FeatureId } from '../../premium/catalog';
import Collection from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import PresetShelf from '../../premium/PresetShelf';
import { listPresets } from '../../premium/presets';
import { useEntitlements } from '../../premium/store';
import DeckEditor, { ORIGINAL, typed } from './DeckEditor';
import { allowedDeck, cardsFor, cleanDeckConfig, deckOf, type DeckConfig } from './premium';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import Glyph from '../../components/Glyph';

interface State {
  /** Card ids, a face-down stack: the next one drawn is cards[drawn]. */
  cards: string[];
  drawn: number;
  turn: number;
  current: string | null;
  /** Clap glass cards drawn so far (the 4th ends the game). */
  glass: number;
  /** Who holds a role, by player id. */
  roles: { questions: string | null; thumb: string | null };
  /** Who drew the last clap glass. */
  loser: string | null;
  over: boolean;
  /** Fixed when the game starts: a custom deck (Premium) or null (the original 60), and its clap glasses. */
  cfg: DeckConfig | null;
  glassTotal: number;
}

type Card = TaskCard & { custom?: boolean };
/** A friend's text that the store app can't show is replaced on loading (so the editor never shows it either). */
const safeDeck = (d: DeckConfig | null) => d && { ...d, custom: d.custom.map((c) => ({ ...c, title: typed(c.title), text: typed(c.text) })) };
const DECK_SPEC = { game: 'klatschen', kind: 'deck', data: (raw: unknown) => safeDeck(cleanDeckConfig(raw)) };
const PICK_KEY = 'klatschen-deck';

const fresh = (cfg: DeckConfig | null): State => ({
  cards: shuffle(deckOf(cfg)),
  cfg,
  glassTotal: cfg ? cfg.counts[GLASS_ID] : 4,
  drawn: 0,
  turn: 0,
  current: null,
  glass: 0,
  roles: { questions: null, thumb: null },
  loser: null,
  over: false,
});

export default function Klatschen({ players, exit }: GameProps) {
  const known = useApp().knows('klatschen');
  const [s, setS] = useState<State | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);
  // The deck picked for the next game: a saved preset, or null for the original deck.
  const [pick, setPick] = useState<{ id: string; deck: DeckConfig } | null>(() => {
    const raw = load<{ id?: unknown; deck?: unknown } | null>(PICK_KEY, null);
    const deck = cleanDeckConfig(raw?.deck);
    return deck && typeof raw?.id === 'string' ? { id: raw.id, deck } : null;
  });
  const choose = (p: { id: string; deck: DeckConfig } | null) => {
    setPick(p);
    save(PICK_KEY, p);
  };
  const [editing, setEditing] = useState<{ id: string | null; name: string; deck: DeckConfig } | null>(null);
  const [looks, setLooks] = useState(false);
  // The pick plays only while it is still saved and Premium; otherwise the original deck (shown picked).
  const live = pick && may('klatschen.deck') && listPresets('klatschen', 'deck').some((p) => p.id === pick.id) ? pick : null;
  // Checked against Premium each time a game starts (Let's go and Play again).
  const start = () => setS(fresh(live ? allowedDeck(live.deck, may) : null));
  usePlaying(!!s);
  useCrewButton(s ? null : 'crew');

  /* ---------- Before the game: the three standing rules ---------- */
  if (!s) {
    return (
      <div className="bd">
        <div className="bd-head">
          <h2 className="bd-title">{t('The three rules')}</h2>
          <p className="lead">{t('They hold all game long. Whoever breaks one claps 1.')}</p>
        </div>
        <div className="kl-rules">
          {STANDING_RULES.map((r) => (
            <div key={r.text} className="kl-rule">
              <span className="kl-rule-emoji">
                <Glyph name={r.icon} />
              </span>
              <span>{t(r.text)}</span>
            </div>
          ))}
        </div>
        {!known && <p className="fine-print">{t('Draw a card each round the table and do what it says. Whoever draws the 4th clap glass claps the glass in the middle, and the game is over.')}</p>}

        <button type="button" className="text-btn nf-looks" onClick={() => setLooks(true)}>
          {t('Table')}
        </button>
        <Collection open={looks} onClose={() => setLooks(false)} categories={['table']} title={t('Table')} />

        <section className="section">
          <h3 className="section-title">{t('Deck')}</h3>
          <div className="preset-list" role="radiogroup" aria-label={t('Deck')}>
            <div className={`preset-row${!live ? ' on' : ''}`}>
              <button type="button" role="radio" aria-checked={!live} className="preset-pick" onClick={() => choose(null)}>
                {t('The original 60 cards')}
              </button>
            </div>
          </div>
          {may('klatschen.deck') ? (
            <PresetShelf
              feature="klatschen.deck"
              spec={DECK_SPEC}
              picked={live?.id}
              title={t('Your own decks')}
              onPick={(p) => choose({ id: p.id, deck: p.data })}
              onEdit={(p) => setEditing(p ? { id: p.id, name: typed(p.name), deck: p.data } : { id: null, name: t('Our deck'), deck: live?.deck ?? ORIGINAL })}
            />
          ) : (
            <Locked feature="klatschen.deck" locked className="preset-locked">
              <span className="preset-locked-title">{t('Cards on and off, how many of each, cards of your own')}</span>
            </Locked>
          )}
        </section>
        {editing && (
          <DeckEditor
            initial={editing}
            onDone={(saved) => {
              setEditing(null);
              if (saved) choose(saved);
            }}
          />
        )}
        <div className="sticky-action">
          <BigButton size="xl" onClick={start}>
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  const byPlayer = (id: string | null) => (id ? players.find((p) => p.id === id) : undefined);

  if (s.over) {
    const loser = byPlayer(s.loser);
    return (
      <div className="bd">
        <Finished game="klatschen" end />
        <div className="bd-head center">
          <span className="kicker">{t('Game over')}</span>
          <span className="kl-end-glass" aria-hidden>
            <Glass level={4} />
          </span>
          <h2 className="bd-title big">{loser ? t('{name} claps the glass', { name: loser.name }) : t('Deck’s empty')}</h2>
          <p className="lead">{t('All the way down. Cheers')}</p>
        </div>
        <div className="sticky-action stack">
          <BigButton onClick={start}>{t('Play again')}</BigButton>
          <BigButton variant="glass" onClick={exit}>
            {t('Back to games')}
          </BigButton>
        </div>
      </div>
    );
  }

  return <Table s={s} setS={setS} players={players} known={known} rulesOpen={rulesOpen} setRulesOpen={setRulesOpen} byPlayer={byPlayer} />;
}

/** How long the slap takes before the card comes off the stack (the CSS animations match). */
const SLAP_MS = 230;

function Table({
  s,
  setS,
  players,
  known,
  rulesOpen,
  setRulesOpen,
  byPlayer,
}: {
  s: State;
  setS: (s: State) => void;
  players: GameProps['players'];
  known: boolean;
  rulesOpen: boolean;
  setRulesOpen: (open: boolean) => void;
  byPlayer: (id: string | null) => GameProps['players'][number] | undefined;
}) {
  const player = players[s.turn % players.length];
  useTurnBubble(player);
  const left = s.cards.length - s.drawn;
  const all = cardsFor(s.cfg);
  const byId = (id: string): Card => all.find((c) => c.id === id)!;
  // The glass fills up in steps of a quarter with 4 clap glasses, in bigger steps with fewer.
  const fill = (n: number) => (n * 4) / s.glassTotal;
  const [slapping, setSlapping] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const card = s.current ? byId(s.current) : null;
  const lastGlass = card?.id === GLASS_ID && s.glass === s.glassTotal;

  /** Slap the stack: a hand comes down and the top card flies off. */
  const slap = () => {
    if (s.current || slapping || left === 0) return;
    setSlapping(true);
    buzz([30, 20, 50]);
    sfx.pop();
    timer.current = window.setTimeout(() => {
      setSlapping(false);
      const id = s.cards[s.drawn];
      const c = byId(id);
      const glass = s.glass + (id === GLASS_ID ? 1 : 0);
      setS({
        ...s,
        drawn: s.drawn + 1,
        current: id,
        glass,
        roles: c.role ? { ...s.roles, [c.role]: player.id } : s.roles,
        loser: glass === s.glassTotal && id === GLASS_ID ? player.id : s.loser,
      });
      if (glass === s.glassTotal && id === GLASS_ID) celebrate();
      else {
        sfx.tick();
        buzz(id === GLASS_ID ? [40, 40, 80] : 15);
      }
    }, SLAP_MS);
  };

  const next = () => {
    if (lastGlass || left === 0) return setS({ ...s, over: true });
    setS({ ...s, current: null, turn: (s.turn + 1) % players.length });
  };

  const qm = byPlayer(s.roles.questions);
  const thumb = byPlayer(s.roles.thumb);

  return (
    <div className="kl fill">
      <div className="kc-status">
        <div className="bd-player">
          <span className="bd-avatar" style={{ background: player.color }}>
            <Avatar name={player.name} color={player.color} photo={player.photo} />
          </span>
          <span className="bd-player-text">
            <span className="bd-player-name">{player.name}</span>
            <span className="bd-player-sub">{s.current ? t('drew a card') : t('your turn')}</span>
          </span>
        </div>
        <span className="kl-glass-count" aria-label={s.glassTotal === 4 ? t('{n} of 4 clap glasses drawn', { n: s.glass }) : t('{n} of {total} clap glasses drawn', { n: s.glass, total: s.glassTotal })}>
          <Glass level={fill(s.glass)} />
          <span>
            {s.glass}/{s.glassTotal}
          </span>
        </span>
      </div>

      {/* The standing rules and who holds a role, in one row of small pills. */}
      <div className="kl-pills">
        <button type="button" className="kc-chip" onClick={() => setRulesOpen(true)}>
          <span aria-hidden="true">
            <Glyph name="ruler" />
          </span>
          <span className="kc-chip-text">{t('3 rules')}</span>
        </button>
        {qm && (
          <button type="button" className="kc-chip" aria-label={t('{name} is Question Master', { name: qm.name })} onClick={() => setRulesOpen(true)}>
            <span aria-hidden="true">
              <Glyph name="question" />
            </span>
            <span className="kc-chip-text">{qm.name}</span>
          </button>
        )}
        {thumb && (
          <button type="button" className="kc-chip" aria-label={t('{name} is Thumb Master', { name: thumb.name })} onClick={() => setRulesOpen(true)}>
            <span aria-hidden="true">
              <Glyph name="thumb" />
            </span>
            <span className="kc-chip-text">{thumb.name}</span>
          </button>
        )}
      </div>

      {/* A pop-art table: the stack in the middle. Slap it! */}
      <div className={`kl-table${slapping ? ' slapping' : ''}${card ? ' revealed' : ''}`}>
        <button type="button" className="kl-stack" onClick={slap} disabled={!!s.current || slapping} aria-label={t('Slap the stack')}>
          {left > 2 && <span className="kl-stack-card under2" />}
          {left > 1 && <span className="kl-stack-card under1" />}
          {left > 0 && (
            <span className="kl-stack-card top">
              <span className="kl-back-logo prost-die" aria-hidden />
              <span className="kl-back-word">{t('Klatschen')}</span>
            </span>
          )}
          <span className="kl-stack-left">{t('{n} left', { n: left })}</span>
        </button>
        {!s.current && !slapping && <span className="kl-slap-hint">{known ? t('Slap it') : t('Slap the stack')}</span>}
        {slapping && (
          <span className="kl-hand" aria-hidden>
            <Glyph name="hand" />
          </span>
        )}
        {/* The glass in the middle of the table. A clap glass card's splash goes in once the card is put away. */}
        <span className="kl-table-glass" aria-hidden>
          <Glass level={fill(card?.id === GLASS_ID ? s.glass - 1 : s.glass)} pour />
          <span className="kl-table-glass-count">
            {card?.id === GLASS_ID ? s.glass - 1 : s.glass}/{s.glassTotal}
          </span>
        </span>
        {card && <Reveal key={s.drawn} card={card} finale={lastGlass} glass={s.glass} total={s.glassTotal} />}
      </div>

      <div className={`sticky-action${s.current ? '' : ' kc-idle'}`}>
        <BigButton size="xl" variant={lastGlass ? 'primary' : 'light'} onClick={next} disabled={!s.current}>
          {lastGlass || left === 0 ? t('Finish game') : <NextName text={t('Next: {name} →')} name={players[(s.turn + 1) % players.length].name} />}
        </BigButton>
      </div>

      <Sheet open={rulesOpen} onClose={() => setRulesOpen(false)} title={t('The three rules')}>
        <div className="kl-rules">
          {STANDING_RULES.map((r) => (
            <div key={r.text} className="kl-rule">
              <span className="kl-rule-emoji">
                <Glyph name={r.icon} />
              </span>
              <span>{t(r.text)}</span>
            </div>
          ))}
          {qm && (
            <div className="kl-rule">
              <span className="kl-rule-emoji">
                <Glyph name="question" />
              </span>
              <span>{t('{name} is Question Master', { name: qm.name })}</span>
            </div>
          )}
          {thumb && (
            <div className="kl-rule">
              <span className="kl-rule-emoji">
                <Glyph name="thumb" />
              </span>
              <span>{t('{name} is Thumb Master', { name: thumb.name })}</span>
            </div>
          )}
        </div>
      </Sheet>
    </div>
  );
}

/** The slapped card: shoots off the stack, spins and lands face up, comic style. */
function Reveal({ card, finale, glass, total }: { card: Card; finale: boolean; glass: number; total: number }) {
  const isGlass = card.id === GLASS_ID;
  // Cards of your own show as typed (store-safe), the originals translated.
  const title = card.custom ? typed(card.title) : t(card.title);
  // A deck with fewer clap glasses (Premium) ends on the last one, not the 4th.
  const text = card.custom ? typed(card.text) : isGlass && total !== 4 ? t('Pour a splash from your glass into the one in the middle. Whoever draws the last one claps the whole glass.') : t(card.text);
  return (
    <div className="kl-reveal" role="status" aria-label={`${title}: ${text}`}>
      <span className={`kl-card${finale ? ' finale' : ''}`} style={{ '--card': card.color } as CSSProperties}>
        <span className="kl-card-emoji">
          <Glyph name={card.icon} />
        </span>
        <span className="kl-card-title">{finale ? (total === 4 ? t('The 4th clap glass') : t('The last clap glass')) : title}</span>
        <span className="kl-card-text">
          {finale ? t('You clap the whole glass in the middle. Down in one') : isGlass ? `${text} (${glass}/${total})` : text}
        </span>
      </span>
    </div>
  );
}

/** The glass in the middle, filling up with every clap glass card. With pour, a stream of beer runs in as it rises. */
function Glass({ level, pour = false }: { level: number; pour?: boolean }) {
  const clip = `kl-in-${useId().replace(/:/g, '')}`;
  const fill = Math.max(0, Math.min(4, level)) / 4;
  const top = 92 - fill * 62;
  // The beer rises by moving (CSS transforms glide on every phone; the rect's y attribute doesn't everywhere).
  const rise = { transform: `translateY(${top}px)` };
  return (
    <svg className="kl-glass" viewBox="0 0 60 100">
      <defs>
        <clipPath id={clip}>
          <path d="M12 26h36l-4 64H16z" />
        </clipPath>
      </defs>
      <path d="M8 18h44l-5 76H13z" className="kl-glass-body" />
      {/* Falls from above to the bottom of the glass (behind the beer) and runs out there: it never
          reaches past the glass. */}
      {pour && fill > 0 && <path key={level} d="M30 -14V86" pathLength={100} className="kl-glass-stream" />}
      <g clipPath={`url(#${clip})`}>
        <rect x="0" y="0" width="60" height="100" className="kl-glass-beer" style={rise} />
        {fill > 0 && <rect x="0" y="-5" width="60" height="6" rx="3" className="kl-glass-foam" style={rise} />}
      </g>
      <path d="M15 26l3 56" className="kl-glass-shine" />
      <path d="M8 18h44l-5 76H13z" className="kl-glass-rim" />
    </svg>
  );
}
