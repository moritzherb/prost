import { useEffect, useLayoutEffect, useRef } from 'react';
import Glyph from '../components/Glyph';
import { AppButton } from '../home/AppIcon';
import { t } from '../i18n';
import { reducedMotion } from '../lib/cardFly';
import { navigate, paths } from '../lib/router';
import { useTopTint } from '../lib/useTopTint';
import { HUB_AREAS } from './areas';

/** Ghosts behind a flying tile: this many afterimages, each a little later and fainter. */
const TRAIL = 5;
/** The fly-out runs 20% quicker than its first draft. */
const K = 0.8;
const OUT = { duration: 640 * K, step: 120 * K, ease: 'cubic-bezier(.33,.75,.35,1)' };
const IN = { duration: 340 * K, step: 55 * K, ease: 'cubic-bezier(.55,0,.8,.45)' };

type Point = { x: number; y: number };
const centreOf = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/**
 * The Hub (spec §7) as a layer over the home screen: its five areas leave the Hub button in the dock
 * one after another, each on its own arc, with a swift trail in white and its own colour, and fly back
 * into it when the Hub closes. Opens at #/hub; an area opens at #/hub/<id>.
 */
export default function HubOverlay({ still = false }: { still?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const running = useRef<Animation[]>([]);
  const closing = useRef(false);
  const scrim = useRef<HTMLDivElement>(null);
  const blur = useRef<HTMLDivElement>(null);
  // The strip under the clock dims with the scrim, as under any other overlay.
  useTopTint(scrim);

  const tiles = () => [...(root.current?.querySelectorAll<HTMLElement>('.hub-grid > .app') ?? [])];
  const origin = () => document.querySelector<HTMLElement>('.app[data-anchor="hub"] .app-icon');

  /** Flies every tile between the dock button and its place (`out`: from the button), leaving ghosts behind. */
  const fly = (out: boolean) => {
    const from = origin();
    const layer = root.current;
    if (!from || !layer) return [];
    const o = centreOf(from.getBoundingClientRect());
    const all: Animation[] = [];
    const cfg = out ? OUT : IN;
    // Every place is read before the first trail goes in: reads between writes lay the page out
    // again for each tile, which on a slower phone held the first frame of the close.
    const placed = tiles().map((tile) => {
      const icon = tile.querySelector<HTMLElement>('.app-icon')!;
      return { tile, icon, label: tile.querySelector<HTMLElement>('.app-label'), c: centreOf(tile.getBoundingClientRect()), ir: icon.getBoundingClientRect() };
    });
    placed.forEach(({ tile, label, c, ir }, i) => {
      const dx = o.x - c.x;
      const dy = o.y - c.y;
      const side = (c.x - o.x) * 0.25;
      const turn = (i % 2 ? 1 : -1) * (out ? 40 + i * 6 : 50);
      const frames: Keyframe[] = out
        ? [
            { transform: `translate(${dx}px, ${dy}px) scale(.22) rotate(${turn}deg)`, opacity: 0, offset: 0 },
            { transform: `translate(${dx}px, ${dy}px) scale(.3) rotate(${turn}deg)`, opacity: 1, offset: 0.08 },
            { transform: `translate(${dx * 0.5 + side}px, ${dy * 0.52 - 34}px) scale(.8) rotate(${turn * 0.35}deg)`, opacity: 1, offset: 0.5 },
            { transform: `translate(${-side * 0.12}px, 7px) scale(1.12) rotate(${-turn * 0.06}deg)`, opacity: 1, offset: 0.82 },
            { transform: 'none', opacity: 1, offset: 1 },
          ]
        : [
            { transform: 'none', opacity: 1, offset: 0 },
            { transform: `translate(${dx * 0.5}px, ${dy * 0.5}px) scale(.62) rotate(${turn * 0.5}deg)`, opacity: 1, offset: 0.5 },
            { transform: `translate(${dx}px, ${dy}px) scale(.22) rotate(${turn}deg)`, opacity: 0, offset: 1 },
          ];
      // Out: first tile first. In: last tile first.
      const delay = (out ? 40 * K + i * cfg.step : (HUB_AREAS.length - 1 - i) * cfg.step);
      const opts: KeyframeAnimationOptions = { duration: cfg.duration, delay, easing: cfg.ease, fill: 'both' };
      const colour = HUB_AREAS[i].color;
      for (let k = 1; k <= TRAIL; k++) {
        const g = document.createElement('i');
        g.className = 'hub-ghost';
        g.style.cssText = `left:${ir.left}px;top:${ir.top}px;width:${ir.width}px;height:${ir.height}px;background:${k % 2 ? '#fff' : colour};transform-origin:${c.x - ir.left}px ${c.y - ir.top}px`;
        layer.insertBefore(g, layer.firstChild);
        const fade = 0.62 - k * 0.09;
        const gf = frames.map((f, n) => ({ transform: f.transform, offset: f.offset, opacity: n === 0 || n === frames.length - 1 ? 0 : fade }));
        all.push(g.animate(gf, { ...opts, delay: delay + k * 24 * K }));
      }
      all.push(tile.animate(frames, opts));
      if (label) {
        all.push(
          label.animate([{ opacity: out ? 0 : 1 }, { opacity: out ? 1 : 0 }], { duration: out ? 220 * K : 90, delay: out ? delay + 440 * K : delay, easing: 'ease-out', fill: 'both' }),
        );
      }
    });
    return all;
  };

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || still || reducedMotion()) return;
    running.current = fly(true);
    return () => {
      running.current.forEach((a) => a.cancel());
      el.querySelectorAll('.hub-ghost').forEach((g) => g.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const go = () => navigate(paths.home);
    if (reducedMotion() || !origin()) return go();
    running.current.forEach((a) => a.cancel());
    root.current?.querySelectorAll('.hub-ghost').forEach((g) => g.remove());
    // The title goes at once; it must not outstay the tiles.
    root.current?.querySelector('.hub-over-title')?.animate([{ opacity: 0 }], { duration: 60, fill: 'forwards' });
    const anims = fly(false);
    // The blur and the dim go as the last tile sets off, over its flight, so they are gone as it lands
    // (held to the end, the screen stayed blurred with nothing on it).
    const fade: KeyframeAnimationOptions = { duration: IN.duration, delay: (HUB_AREAS.length - 1) * IN.step, easing: 'ease-out', fill: 'forwards' };
    for (const el of [blur.current, scrim.current]) if (el) anims.push(el.animate([{ opacity: 1 }, { opacity: 0 }], fade));
    // The strip under the clock follows the dim's fade (useTopTint looks again on a style change).
    scrim.current?.style.setProperty('--closing', '1');
    Promise.all(anims.map((a) => a.finished)).then(go, go);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div ref={root} className={`hub-over${still ? ' still' : ''}`} role="dialog" aria-modal="true" aria-label={t('prost Hub')}>
      <div ref={blur} className="hub-blur" />
      <div ref={scrim} className="hub-scrim" onClick={close} />
      <h1 className="hub-over-title">{t('prost Hub')}</h1>
      <nav className="hub-grid" aria-label={t('prost Hub')}>
        {HUB_AREAS.map((a) => (
          <AppButton key={a.id} label={t(a.name)} color={a.color} glyph={<Glyph name={a.glyph} />} onOpen={() => navigate(paths.hub(a.id))} />
        ))}
      </nav>
    </div>
  );
}
