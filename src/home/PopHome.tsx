import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { sharp } from '../lib/photo';
import Alert from '../components/Alert';
import { initialOf } from '../components/Avatar';
import CrewSheet from '../components/CrewSheet';
import { DiceIcon, PeopleIcon, PersonIcon, SlidersIcon } from '../components/Icons';
import { findGame, GAMES, playableGames } from '../games/registry';
import type { GameDefinition } from '../games/types';
import { getLang, t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { playIntro } from '../lib/intro';
import { launch, lastLaunched } from '../lib/launch';
import { useLayer } from '../lib/layers';
import { lineup } from '../lib/lineup';
import { pick } from '../lib/random';
import { recentGames, suggested } from '../lib/recent';
import { followFade, topColor, topLayer } from '../lib/themeColor';
import { useTopTint } from '../lib/useTopTint';
import { loadPhoto, wallpaperFor } from '../lib/wallpaper';
import { navigate, paths, takeSwipedBack } from '../lib/router';
import { useRoom } from '../net/RoomProvider';
import { useApp } from '../state/AppState';
import { AppButton, GameGlyph, glyphsOf, IconArt } from './AppIcon';
import Launcher from './Launcher';
import AlbumSheet from './AlbumSheet';
import { isWidget, kindOf, loadHidden, loadOrder, loadWidgets, newAlbum, saveHidden, saveOrder, saveWidgets, type Widget } from './order';
import Springboard from './Springboard';
import { useStories } from './Stories';
import { usePlatform } from './usePlatform';
import WidgetPicker from './WidgetPicker';
import { AlbumWidget, CrewCookie, CrewWidget, LastWidget, TogetherWidget } from './Widgets';
import { useProfile } from '../net/profile';

/**
 * Home in the new look: the phone's own home screen, an iPhone's on iPhones and an Android
 * phone's on Android. The games are its apps; opening one grows its page out of the icon.
 */
export default function PopHome() {
  const os = usePlatform();
  const { players, settings } = useApp();
  // The wallpaper; while home shows, the strip under the clock takes the colour of its top edge.
  const [photo] = useState(loadPhoto);
  const wall = wallpaperFor(settings.wallpaper, photo);
  useLayoutEffect(() => {
    const top = wall.top;
    if (!top) return;
    const from = topColor();
    const layer = topLayer(from);
    const home = document.querySelector<HTMLElement>('.os-home');
    // No fade coming back from a game (home zooms in fully opaque, lib/intro.ts): the strip takes
    // the wallpaper's top at once.
    const stop = home ? followFade(home, from, top, layer.set) : (layer.set(top), () => {});
    return () => {
      stop();
      layer.release();
    };
  }, [wall.top]);
  const room = useRoom();
  const { profile: me } = useProfile();
  const inRoom = room.status === 'open' || room.status === 'reconnecting';
  const [rolling, setRolling] = useState<GameDefinition | null>(null);
  const timer = useRef<number>(undefined);
  const landing = useRef<number>(undefined);
  useEffect(
    () => () => {
      window.clearInterval(timer.current);
      window.clearTimeout(landing.current);
    },
    [],
  );

  const [returning] = useState(() => lastLaunched());
  // Every time home shows again (back from a game, a screen, the back swipe), it zooms in as the
  // iPhone's does after closing an app, as on opening the app. Not at start-up: the start-up screen's fade does that itself.
  useLayoutEffect(() => {
    // (Not after the phone's own swipe back: it has moved home's picture in already.)
    if (!document.getElementById('boot') && !takeSwipedBack()) playIntro();
  }, []);
  // The last three games played on this phone, newest first.
  const [recent] = useState(() => recentGames().map(findGame).filter((g): g is GameDefinition => !!g));
  // Android shows its favourites on the home screen: the recent games, then the line-up, then the rest.
  const [favorites] = useState(() => {
    const ids = [...recentGames(), ...lineup(GAMES.filter((g) => g.component || g.online).map((g) => g.id)), ...GAMES.map((g) => g.id)];
    return [...new Set(ids)].map(findGame).filter((g): g is GameDefinition => !!g);
  });
  const all = GAMES.map((g) => g.id);
  const [widgets, setWidgets] = useState(() => loadWidgets(os, all));
  // Where the user put the widgets and the games (hold one to move them); until then, the order above.
  const [order, setOrder] = useState(() => {
    const first = widgets.map((w) => w.id);
    return loadOrder(os, all, first) ?? [...first, ...(os === 'android' ? favorites.map((g) => g.id) : all)];
  });
  // The games taken off the home screen (still in the App Library, the search and the drawer).
  const [hidden, setHidden] = useState(() => loadHidden(os));
  const [crew, setCrew] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  /** The widgets to add are showing: the new one goes in front of `before`. */
  const [adding, setAdding] = useState<{ before: string | null; full?: boolean } | null>(null);
  /** The album whose name and games are being changed. */
  const [album, setAlbum] = useState<string | null>(null);
  // Over the shuffle, the strip under the clock dims with it.
  const roulette = useRef<HTMLDivElement>(null);
  useTopTint(roulette, !!rolling);
  const stopShuffle = () => {
    window.clearInterval(timer.current);
    window.clearTimeout(landing.current);
    setRolling(null);
  };
  useLayer(!!rolling, stopShuffle);
  const items = order.filter((id) => !hidden.includes(id));
  const keepOrder = useCallback(
    (ids: string[]) => {
      setOrder(ids);
      saveOrder(os, ids);
    },
    [os],
  );
  const keepWidgets = (next: Widget[]) => {
    setWidgets(next);
    saveWidgets(os, next);
  };
  const addWidget = (kind: string) => {
    const w = kind === 'album' ? newAlbum(widgets) : { id: `w:${kind}` };
    const before = adding?.before;
    const at = before ? order.indexOf(before) : order.length;
    keepWidgets([...widgets, w]);
    keepOrder([...order.slice(0, at), w.id, ...order.slice(at)]);
    setAdding(null);
    // An album is nothing yet: its games come next.
    if (kind === 'album') setAlbum(w.id);
  };
  // Android: what fits on its home screen; taking one off leaves its place free (the next game
  // doesn't move up into it), so a game can be put there from all games.
  const visible = useRef<string[] | null>(null);
  const remove = (id: string) => {
    setRemoving(null);
    if (isWidget(id)) {
      keepWidgets(widgets.filter((w) => w.id !== id));
      return keepOrder(order.filter((x) => x !== id));
    }
    const shown = visible.current;
    const beyond = os === 'android' && shown ? items.filter((x) => !isWidget(x) && !shown.includes(x)) : [];
    const next = [...new Set([...hidden, id, ...beyond])];
    setHidden(next);
    saveHidden(os, next);
  };
  // Back on the home screen (Android, held in all games): no longer hidden, and placed right after
  // the last app that shows, so it shows too.
  const add = (id: string, after: string | null) => {
    const next = hidden.filter((x) => x !== id);
    setHidden(next);
    saveHidden(os, next);
    const rest = order.filter((x) => x !== id);
    // First of the games: after the widgets that stand in front.
    const at = after ? rest.indexOf(after) + 1 : [...rest, ''].findIndex((x) => !isWidget(x));
    keepOrder([...rest.slice(0, at), id, ...rest.slice(at)]);
  };

  // The shuffle, as on the classic home: a quick roulette of games, then the picked one opens.
  const shuffle = () => {
    const pool = playableGames();
    if (!pool.length) return navigate(paths.games());
    if (rolling) return;
    const target = pick(pool);
    let n = 0;
    setRolling(pick(GAMES));
    timer.current = window.setInterval(() => {
      n++;
      sfx.tick();
      buzz(5);
      if (n >= 14) {
        window.clearInterval(timer.current);
        setRolling(target);
        // Cleared if home goes away meanwhile (e.g. the host starts a game for the room).
        landing.current = window.setTimeout(() => {
          launch(document.querySelector('.os-roulette .app-icon'), target, () => navigate(paths.game(target.id)), glyphsOf(target));
          setRolling(null);
        }, 650);
      } else setRolling(pick(GAMES));
    }, 90);
  };

  const dock = (
    <>
      <AppButton label={t('Shuffle')} tone="lime" glyph={<DiceIcon />} onOpen={shuffle} />
      <AppButton
        label={(inRoom && room.code) || t('Together')}
        tone="dark"
        glyph={<PeopleIcon />}
        badge={inRoom ? room.members.filter((m) => m.online).length : undefined}
        onOpen={() => navigate(paths.room)}
      />
      {/* The Hub (your profile, friends, game nights, collection): your own picture on it, not a generic one. */}
      <AppButton
        anchor="hub"
        label={t('Hub')}
        name={t('prost Hub')}
        color={me.color}
        glyph={me.photo ? <img className="app-photo" src={sharp(me.photo)} alt="" draggable={false} /> : <span className="app-initial">{initialOf(me.name) || <PersonIcon />}</span>}
        onOpen={() => navigate(paths.hub())}
      />
      <AppButton label={t('Settings')} tone="dark" glyph={<SlidersIcon />} onOpen={() => navigate(paths.settings)} />
    </>
  );

  const stories = useStories(widgets.some((w) => w.id === 'w:story'));
  /** A widget as it shows on this phone's home screen, and its name. */
  const widget = (w: Widget): { node: ReactNode; label: string } => {
    const android = os === 'android';
    switch (kindOf(w.id)) {
      case 'crew': {
        const Crew = android ? CrewCookie : CrewWidget;
        return { node: <Crew players={players} onOpen={() => setCrew(true)} />, label: t('Crew') };
      }
      case 'last':
        if (android && !recent[0]) return { node: <TogetherWidget />, label: t('Together') };
        return { node: <LastWidget game={recent[0] ?? null} onShuffle={shuffle} />, label: recent[0] ? t('Last played') : t('Shuffle') };
      case 'story':
        return { node: stories.widget, label: t('Stories') };
      case 'album':
        return { node: <AlbumWidget name={w.name} apps={w.apps ?? []} onEdit={() => setAlbum(w.id)} />, label: w.name || t('Album') };
    }
  };
  const editing = widgets.find((w) => w.id === album);

  const lang = getLang();
  // "Tue 3 Nov" / "Di. 3. Nov."
  const date = new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const common = {
    items,
    widgets: Object.fromEntries(widgets.map((w) => [w.id, widget(w)])),
    returning,
    dock,
    wall,
    suggestions: suggested(recent.map((g) => g.id), favorites.map((g) => g.id)).map(findGame).filter((g): g is GameDefinition => !!g),
    onOrder: keepOrder,
    onRemove: setRemoving,
    onTap: (id: string) => {
      if (isWidget(id) && kindOf(id) === 'album') setAlbum(id);
    },
    onPlus: (before: string | null, full?: boolean) => setAdding({ before, full }),
    onAdd: add,
    onVisible: (ids: string[]) => {
      visible.current = ids;
    },
  };

  return (
    <>
      {os === 'android' ? <Launcher {...common} date={date} /> : <Springboard {...common} />}
      <CrewSheet open={crew} onClose={() => setCrew(false)} />
      {stories.windows}
      <WidgetPicker open={!!adding} full={!!adding?.full} have={widgets} show={widget} onPick={addWidget} onClose={() => setAdding(null)} />
      <AlbumSheet album={editing} onChange={(w) => keepWidgets(widgets.map((x) => (x.id === w.id ? w : x)))} onClose={() => setAlbum(null)} />
      {removing && (
        <Alert
          title={t('Remove “{name}”?', { name: isWidget(removing) ? common.widgets[removing].label : t(findGame(removing)!.name) })}
          text={isWidget(removing) ? t('The + next to Done brings it back.') : os === 'android' ? t('It stays with all games and in the search.') : t('It stays in the App Library and in the search.')}
          action={t('Remove')}
          onConfirm={() => remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
      {rolling && (
        <div ref={roulette} className="os-roulette" aria-live="polite">
          <div className="os-roulette-card">
            <IconArt color={rolling.color} size="lg">
              <GameGlyph game={rolling} />
            </IconArt>
            <span className="os-roulette-name">{t(rolling.name)}</span>
          </div>
          <span className="os-roulette-caption">{t('Picking your game…')}</span>
        </div>
      )}
    </>
  );
}
