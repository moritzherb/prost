import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Avatar from "../../components/Avatar";
import EndActions from "../../components/EndActions";
import Finished from "../../components/Finished";
import { t } from "../../i18n";
import { buzz, sfx } from "../../lib/fx";
import { useHeld } from "../../lib/hold";
import { usePersistentState } from "../../lib/storage";
import Sheet from "../../components/Sheet";
import { useBarButton, useCrewButton } from "../../lib/turn";
import type { GameProps } from "../types";
import {
  advance,
  cleanGlass,
  MIN_POUR,
  newGlass,
  pass,
  pour,
  pourerOf,
  type Glass,
} from "./logic";

export default function Titanic({ players }: GameProps) {
  const [g, setG] = usePersistentState<Glass>(
    "titanic:game",
    newGlass(),
    cleanGlass,
  );
  // While pouring: the level as it rises (stored once the pour ends, or the glass sinks).
  const [live, setLive] = useState<number | null>(null);
  const pouring = useRef<{
    from: number;
    level: number;
    last: number;
    raf: number;
  } | null>(null);
  const [sheet, setSheet] = useState(false);
  const held = useHeld();
  useCrewButton(g.sunk ? null : "crew");
  const ids = players.map((p) => p.id);
  const who = (id: string | null) => players.find((p) => p.id === id);
  const up = who(pourerOf(g, ids));
  const sunkBy = who(g.sunk);

  const stop = (sinkNow?: number) => {
    const p = pouring.current;
    if (!p) return;
    cancelAnimationFrame(p.raf);
    pouring.current = null;
    const raw = (sinkNow ?? p.level) - p.from;
    // A plain glass: no creeping forward with a drop.
    const amount =
      g.mode === "glass" && raw > 0 ? Math.max(raw, MIN_POUR) : raw;
    setLive(null);
    const next = pour(g, amount, ids);
    if (next.sunk) {
      sfx.pop();
      buzz([60, 60, 120]);
      setG(next);
    } else setG(pass(next, amount > 0, ids));
  };

  const start = () => {
    if (g.sunk || pouring.current || held) return;
    buzz(8);
    const frame = () => {
      const p = pouring.current;
      if (!p) return;
      const now = performance.now();
      // In a plain glass the pour slows down near the brim, so it is stepped frame by frame.
      p.level = advance(p.level, (now - p.last) / 1000, g.mode);
      p.last = now;
      if (p.level >= g.sink) return stop(g.sink);
      setLive(p.level);
      p.raf = requestAnimationFrame(frame);
    };
    pouring.current = {
      from: g.level,
      level: g.level,
      last: performance.now(),
      raf: requestAnimationFrame(frame),
    };
  };
  // Shot-o-Clock (or leaving the screen) ends a pour where it is.
  useEffect(() => {
    if (held) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);
  useEffect(() => () => cancelAnimationFrame(pouring.current?.raf ?? 0), []);

  const key = (e: KeyboardEvent, down: boolean) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (down && !e.repeat) start();
    if (!down) stop();
  };

  const level = live ?? g.level;
  const plain = g.mode === "glass";
  const started = g.pours > 0 || live != null || !!g.sunk;
  useBarButton(
    "options",
    started
      ? null
      : {
          label: t("Mode"),
          icon: "options",
          run: () => setSheet(true),
        },
  );
  return (
    <div className="bd tt">
      {g.sunk && <Finished game="titanic" end />}
      <div className="kc-status">
        {up && (
          <div className={`bd-player${g.sunk ? " idle" : ""}`}>
            <span
              className="bd-avatar"
              style={{ background: (sunkBy ?? up).color }}
            >
              <Avatar
                name={(sunkBy ?? up).name}
                color={(sunkBy ?? up).color}
                photo={(sunkBy ?? up).photo}
              />
            </span>
            <span className="bd-player-text">
              <span className="bd-player-name">{(sunkBy ?? up).name}</span>
              <span className="bd-player-sub">
                {sunkBy ? (plain ? t("spilled it") : t("sank it")) : t("pours")}
              </span>
            </span>
          </div>
        )}
      </div>
      <div className="tt-stage">
        {plain ? (
          <PlainGlass level={level} over={!!g.sunk} />
        ) : (
          <PintGlass level={level} sunk={!!g.sunk} />
        )}
        <p className="tt-says center" aria-live="polite">
          {sunkBy
            ? plain
              ? t("{name} spilled it! Time to drink.", { name: sunkBy.name })
              : t("{name} sank it! Chug the whole glass.", {
                  name: sunkBy.name,
                })
            : live != null
              ? t("Pouring…")
              : plain
                ? t("Hold to pour. Don’t spill it.")
                : t("Hold to pour. Let go when you dare.")}
        </p>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title={t("Mode")}>
        <div className="tt-modes" role="radiogroup" aria-label={t("Mode")}>
          {(["shot", "glass"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={g.mode === m}
              className={`tt-mode${g.mode === m ? " on" : ""}`}
              onClick={() => setG(newGlass(undefined, m))}
            >
              {m === "shot" ? t("Small glass") : t("Full glass")}
            </button>
          ))}
        </div>
        <p className="tt-mode-note">
          {g.mode === "glass"
            ? t("A plain glass: pour it full, and whoever spills it loses.")
            : t("A small glass floats in a pint: whoever sinks it loses.")}
        </p>
      </Sheet>
      <div className="tt-foot">
        {g.sunk ? (
          <EndActions again={() => setG(newGlass(undefined, g.mode))} />
        ) : (
          <div className="sticky-action">
            <button
              type="button"
              className={`big-btn big-btn-xl big-btn-primary tt-pour${live != null ? " on" : ""}`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                start();
              }}
              onPointerUp={() => stop()}
              onPointerCancel={() => stop()}
              onKeyDown={(e) => key(e, true)}
              onKeyUp={(e) => key(e, false)}
              onContextMenu={(e) => e.preventDefault()}
            >
              {t("Hold to pour")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** A full pint with a small glass floating in it: the fuller it is, the deeper it sits. */
function PintGlass({ level, sunk }: { level: number; sunk: boolean }) {
  // The small glass's rim: well above the beer when empty, all but at the surface (y 70) when full; on the bottom once sunk.
  const y = sunk ? 196 : 44 + level * 24;
  return (
    <svg
      className={`tt-glass${sunk ? " sunk" : ""}`}
      viewBox="0 0 160 290"
      role="img"
      aria-label={
        sunk
          ? t("The small glass sank")
          : t("The small glass is {n}% full", { n: Math.round(level * 100) })
      }
    >
      <defs>
        <clipPath id="tt-inside">
          <path d="M22 24h116l-12 222c0 5-4 8-9 8H43c-5 0-9-3-9-8z" />
        </clipPath>
      </defs>
      <g clipPath="url(#tt-inside)">
        <rect x="0" y="70" width="160" height="200" fill="#f2b43a" />
        <rect x="0" y="62" width="160" height="10" fill="#fffaf0" />
        <g
          className="tt-shot"
          style={{
            transform: `translateY(${y}px) rotate(${sunk ? 14 : 0}deg)`,
          }}
        >
          {/* Its inside is its own: the beer around it never shows through. */}
          <path d="M58 0h44l-4 48H62z" fill="var(--bg, #f2f2f7)" />
          <rect
            x="60"
            y={46 - level * 42}
            width="40"
            height={level * 42 + 2}
            fill="#cfe9ff"
            clipPath="url(#tt-small)"
          />
          <path
            d="M58 0h44l-4 48H62z"
            fill="rgba(255,255,255,.18)"
            stroke="#151612"
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </g>
      </g>
      <clipPath id="tt-small">
        <path d="M60 2h40l-3.4 44H63.4z" />
      </clipPath>
      <path
        d="M22 24h116l-12 222c0 5-4 8-9 8H43c-5 0-9-3-9-8z"
        fill="none"
        stroke="color-mix(in srgb, var(--ink, #151612) 70%, transparent)"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {sunk && (
        <g className="tt-splash" aria-hidden="true">
          {[
            [48, 8],
            [80, -2],
            [112, 8],
            [30, 22],
            [130, 22],
          ].map(([x, yy], i) => (
            <circle
              key={i}
              cx={x}
              cy={yy + 20}
              r={4 + (i % 2) * 2}
              style={{ animationDelay: `${i * 40}ms` }}
            />
          ))}
        </g>
      )}
    </svg>
  );
}

/** The glass outline, shared by the clip, the beer and the rim. */
const GLASS = "M22 24h116l-12 222c0 5-4 8-9 8H43c-5 0-9-3-9-8z";

/** A plain glass of beer with a head of foam, poured up to the brim; past it, foam and beer run
 *  over the edge, down the outside and onto the table. The picture never moves or zooms. */
function PlainGlass({ level, over }: { level: number; over: boolean }) {
  const top = 246 - level * 222;
  return (
    <svg
      className={`tt-glass plain${over ? " over" : ""}`}
      viewBox="0 0 160 290"
      role="img"
      aria-label={
        over
          ? t("The glass spilled over")
          : t("The glass is {n}% full", { n: Math.round(level * 100) })
      }
    >
      <defs>
        <clipPath id="tt-plain">
          <path d={GLASS} />
        </clipPath>
      </defs>
      {over && (
        <g className="tt-puddle" aria-hidden="true">
          <ellipse cx="80" cy="270" rx="76" ry="9" fill="#f2b43a" />
          <ellipse cx="80" cy="268" rx="50" ry="5" fill="#fbd16a" />
        </g>
      )}
      <g clipPath="url(#tt-plain)">
        <rect x="0" y={top} width="160" height={260 - top} fill="#f2b43a" />
        {level > 0.02 && (
          <>
            <rect x="0" y={top} width="160" height="9" fill="#fffaf0" />
            <rect x="0" y={top + 9} width="160" height="3" fill="#f6d27a" />
          </>
        )}
      </g>
      <path
        d={GLASS}
        fill="none"
        stroke="color-mix(in srgb, var(--ink, #151612) 70%, transparent)"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {over && (
        <g className="tt-over" aria-hidden="true">
          <path
            className="tt-stream"
            d="M17 30L29 234"
            stroke="#f2b43a"
            strokeWidth="6"
            strokeLinecap="round"
            pathLength={1}
          />
          <path
            className="tt-stream d2"
            d="M143 30L133 190"
            stroke="#f2b43a"
            strokeWidth="6"
            strokeLinecap="round"
            pathLength={1}
          />
          <path
            className="tt-stream front"
            d="M72 28L74 170"
            stroke="#e39f2a"
            strokeWidth="5"
            strokeLinecap="round"
            pathLength={1}
          />
          <path
            className="tt-foam"
            d="M20 26C14 12 30 2 46 9C54 -2 74 -2 80 7C90 -3 110 -1 116 9C132 3 148 14 140 26Z"
            fill="#fffaf0"
            stroke="#e8d9b5"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle className="tt-fall" cx="29" cy="238" r="3.5" fill="#f2b43a" />
          <circle
            className="tt-fall d2"
            cx="133"
            cy="194"
            r="3"
            fill="#f2b43a"
          />
          <circle className="tt-fall d3" cx="29" cy="238" r="2.5" fill="#f2b43a" />
        </g>
      )}
    </svg>
  );
}
