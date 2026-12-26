import { useRef, type CSSProperties, type ReactNode } from 'react';
import AppDie from '../components/AppDie';
import Avatar from '../components/Avatar';
import { PhoneIcon, PlusIcon } from '../components/Icons';
import Tap from '../components/Tap';
import type { GameDefinition } from '../games/types';
import { findGame } from '../games/registry';
import { t } from '../i18n';
import { launch } from '../lib/launch';
import { navigate, paths } from '../lib/router';
import { useFitWords } from '../lib/useFitWords';
import type { Player } from '../state/AppState';
import { AppButton, GameGlyph, glyphsOf, shortName, unpressed } from './AppIcon';

/**
 * A widget in its place on the home screen, as big as two by two apps with their names (`at`: the first
 * of them, where it shares the apps' grid). While they are moved, the "−" takes it off (useHomeEdit.ts).
 */
export function WidgetCell({ id, label, at, children }: { id: string; label?: string; at?: { row: number; col: number }; children: ReactNode }) {
  return (
    <div className={`os-widget${at?.col ? ' right' : ''}`} data-id={id} style={at && { gridArea: `${at.row + 1} / ${at.col + 1} / span 2 / span 2` }}>
      <div className="w-hold">
        {children}
        <span className="app-x" aria-hidden />
      </div>
      {label && (
        <span className="app-label" aria-hidden>
          {label}
        </span>
      )}
    </div>
  );
}

/** While the home screen is rearranged: Done, and right beside it the plus for another widget. */
export function EditBar({ className, onDone, onPlus }: { className: string; onDone: () => void; onPlus: () => void }) {
  return (
    <div className="os-edit">
      <button type="button" className={`${className} os-done`} onClick={onDone}>
        {t('Done')}
      </button>
      <button type="button" className="os-add" aria-label={t('Add widget')} onClick={onPlus}>
        <PlusIcon />
      </button>
    </div>
  );
}

/** The crew's faces, overlapping a little. */
function Faces({ players, max = 4 }: { players: Player[]; max?: number }) {
  const shown = players.slice(0, max);
  return (
    <span className="w-faces">
      {shown.length ? (
        shown.map((p) => (
          <span key={p.id} className="w-face" style={{ '--f': p.color } as CSSProperties}>
            <Avatar name={p.name} color={p.color} photo={p.photo} />
          </span>
        ))
      ) : (
        <span className="w-face none">+</span>
      )}
    </span>
  );
}

/** Who plays tonight: their faces and how many. Opens the crew (components/CrewSheet.tsx). */
export function CrewWidget({ players, onOpen }: { players: Player[]; onOpen: () => void }) {
  return (
    <Tap className="widget w-crew" onClick={onOpen} ariaLabel={t('The crew')}>
      <Faces players={players} />
      <span className="w-title">{t('The crew')}</span>
      <span className="w-sub">{players.length ? t('{n} players', { n: players.length }) : t('Who’s playing tonight?')}</span>
    </Tap>
  );
}

/** The game played last, to jump back in; before the first game, the shuffle. */
export function LastWidget({ game, onShuffle }: { game: GameDefinition | null; onShuffle: () => void }) {
  if (!game) {
    return (
      <Tap className="widget w-last w-shuffle" onClick={onShuffle} ariaLabel={t('Shuffle')}>
        <span className="w-pop" aria-hidden>
          <AppDie size={58} />
        </span>
        <span className="w-kicker">{t('Shuffle')}</span>
        <span className="w-title">{t('We pick, you play')}</span>
      </Tap>
    );
  }
  return <LastGame game={game} />;
}

function LastGame({ game }: { game: GameDefinition }) {
  // It may break after a slash between words ("Princess/ King").
  const name = t(game.name).replace(/(?<=\p{L})\/(?=\p{L})/gu, '/\u200b');
  const title = useRef<HTMLSpanElement>(null);
  useFitWords(title, name);
  return (
    <Tap
      className="widget w-last"
      style={{ '--c': game.color } as CSSProperties}
      ariaLabel={`${t('Last played')}: ${t(game.name)}`}
      onClick={(e) => {
        const widget = e.currentTarget;
        unpressed(widget, () => launch(widget, game, () => navigate(paths.game(game.id)), glyphsOf(game)));
      }}
    >
      <span className="w-kicker">{t('Last played')}</span>
      <span className="w-pop" aria-hidden>
        <GameGlyph game={game} />
      </span>
      <span className="w-title" ref={title}>
        {name}
      </span>
    </Tap>
  );
}

/** Android, before the first game: playing together, each on their own phone. */
export function TogetherWidget() {
  return (
    <Tap className="widget w-last w-together" onClick={() => navigate(paths.room)} ariaLabel={t('Together')}>
      <span className="w-kicker">{t('Together')}</span>
      <span className="w-pop" aria-hidden>
        <PhoneIcon />
      </span>
      <span className="w-title">{t('Every phone joins')}</span>
    </Tap>
  );
}

/** Four games in a folder, as the App Library's (Springboard.tsx, LibraryGroup), to open right from it. */
export function AlbumWidget({ name, apps, onEdit }: { name?: string; apps: string[]; onEdit: () => void }) {
  return (
    // Beside the games it opens the window to choose them, as the plus of an empty one does.
    <div className="widget w-album" role="group" aria-label={name || t('Album')} onClick={(e) => e.target === e.currentTarget && onEdit()}>
      {apps.map(findGame).map(
        (g) =>
          g && <AppButton key={g.id} label={shortName(g)} name={t(g.name)} color={g.color} glyph={<GameGlyph game={g} />} onOpen={(icon) => launch(icon, g, () => navigate(paths.game(g.id)), glyphsOf(g))} />,
      )}
      {!apps.length && (
        <Tap className="w-album-add" onClick={onEdit} ariaLabel={t('Choose games')}>
          <PlusIcon />
        </Tap>
      )}
    </div>
  );
}

/** A Material "cookie": a circle with nine soft bumps, as a clip-path. */
const COOKIE = `polygon(${Array.from({ length: 72 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2;
  const r = 46 + 4 * Math.cos(9 * a);
  return `${(50 + r * Math.cos(a)).toFixed(2)}% ${(50 + r * Math.sin(a)).toFixed(2)}%`;
}).join(', ')})`;

/** Android: the crew on a cookie shape (their faces, how many). Opens the crew. The shuffle is in the dock. */
export function CrewCookie({ players, onOpen }: { players: Player[]; onOpen: () => void }) {
  return (
    <Tap className="w-cookie" onClick={onOpen} ariaLabel={`${t('The crew')}: ${t('{n} players', { n: players.length })}`}>
      <span className="w-cookie-shape" style={{ clipPath: COOKIE }} aria-hidden />
      <span className="w-cookie-in">
        {/* Three at most: more would reach out over the cookie's bumps. */}
        <Faces players={players} max={3} />
        {players.length ? t('{n} players', { n: players.length }) : t('The crew')}
      </span>
    </Tap>
  );
}
