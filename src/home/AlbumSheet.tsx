import { useMemo, useRef, useState } from 'react';
import { CheckIcon } from '../components/Icons';
import Sheet from '../components/Sheet';
import { GAMES } from '../games/registry';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { unfill } from '../lib/noAutofill';
import { GameGlyph, IconArt, shortName } from './AppIcon';
import { ALBUM_MAX, ALBUM_NAME, type Widget } from './order';

/**
 * An album's window: its name in the field on top, the games in it, and under them all games to choose
 * from. Everything counts at once. As in the crew window nothing here moves for the keyboard (`data-still`).
 */
export default function AlbumSheet({ album, onChange, onClose }: { album: Widget | undefined; onChange: (album: Widget) => void; onClose: () => void }) {
  return (
    <Sheet open={!!album} onClose={onClose} title={t('Album')} closeLabel={t('Done')} still>
      {album && <Album key={album.id} album={album} onChange={onChange} />}
    </Sheet>
  );
}

function Album({ album, onChange }: { album: Widget; onChange: (album: Widget) => void }) {
  const [name, setName] = useState(album.name ?? '');
  const input = useRef<HTMLInputElement>(null);
  const games = useMemo(() => [...GAMES].sort((a, b) => t(a.name).localeCompare(t(b.name))), []);
  const apps = album.apps ?? [];
  const full = apps.length >= ALBUM_MAX;

  const toggle = (id: string) => {
    if (full && !apps.includes(id)) {
      sfx.boo();
      return buzz([30, 40, 30]);
    }
    sfx.pop();
    buzz();
    onChange({ ...album, apps: apps.includes(id) ? apps.filter((x) => x !== id) : [...apps, id] });
  };

  return (
    <div className="album-sheet" data-still onMouseDown={(e) => (e.target as Element).closest('button') && e.preventDefault()}>
      <form
        className="add-player"
        onSubmit={(e) => {
          e.preventDefault();
          input.current?.blur();
        }}
      >
        <input
          ref={input}
          className="add-player-input"
          type="search"
          name="prost-album"
          aria-label={t('Album name')}
          value={name}
          maxLength={ALBUM_NAME}
          placeholder={unfill(t('Album name'))}
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoCapitalize="words"
          onChange={(e) => {
            setName(e.target.value);
            onChange({ ...album, name: e.target.value.trim() });
          }}
        />
      </form>
      <span className="album-count" aria-live="polite">
        {t('{n} of {m}', { n: apps.length, m: ALBUM_MAX })}
      </span>
      <div className="album-games sheet-list">
        {games.map((g) => {
          const on = apps.includes(g.id);
          return (
            <button key={g.id} type="button" className={`app album-game${on ? ' on' : full ? ' off' : ''}`} aria-pressed={on} aria-label={t(g.name)} onClick={() => toggle(g.id)}>
              <IconArt
                color={g.color}
                corner={
                  on && (
                    <span className="album-tick" aria-hidden>
                      <CheckIcon />
                    </span>
                  )
                }
              >
                <GameGlyph game={g} />
              </IconArt>
              <span className="app-label">{shortName(g)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
