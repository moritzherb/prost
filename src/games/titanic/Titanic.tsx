import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Avatar from "../../components/Avatar";
import EndActions from "../../components/EndActions";
import Finished from "../../components/Finished";
import { t } from "../../i18n";
import { buzz, sfx } from "../../lib/fx";
import { useHeld } from "../../lib/hold";
import { usePersistentState } from "../../lib/storage";
import { useCrewButton } from "../../lib/turn";
import type { GameProps } from "../types";
import {
  cleanGlass,
  MIN_POUR,
  newGlass,
  pass,
  pour,
  pourerOf,
  type Glass,
} from "./logic";

/** How fast the shot glass fills while the button is held (a whole glass in about 4.5 s). */
const RATE = 0.22;

export default function Titanic({ players }: GameProps) {
  const [g, setG] = usePersistentState<Glass>(
    "titanic:game",
    newGlass(),
    cleanGlass,
  );
  // While pouring: the level as it rises (stored once the pour ends, or the glass sinks).
  const [live, setLive] = useState<number | null>(null);
  const pouring = useRef<{ from: number; start: number; raf: number } | null>(
    null,
  );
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
    const raw =
      (sinkNow ?? p.from + ((performance.now() - p.start) / 1000) * RATE) -
      p.from;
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
    const from = g.level;
    const begin = performance.now();
    buzz(8);
    const frame = () => {
      const level = Math.min(
        1,
        from + ((performance.now() - begin) / 1000) * RATE,
      );
      if (level >= g.sink) return stop(g.sink);
      setLive(level);
      pouring.current!.raf = requestAnimationFrame(frame);
    };
    pouring.current = { from, start: begin, raf: requestAnimationFrame(frame) };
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
      <div className="tt-modes" role="radiogroup" aria-label={t("Mode")}>
        {(["shot", "glass"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={g.mode === m}
            className={`tt-mode${g.mode === m ? " on" : ""}`}
            disabled={started && g.mode !== m}
            onClick={() => !started && setG(newGlass(undefined, m))}
          >
            {m === "shot" ? t("Small glass") : t("Full glass")}
          </button>
        ))}
      </div>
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

/** A plain glass of beer, poured up to the brim; past it, foam and beer run over the edge onto the table. */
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
          <path d="M22 24h116l-12 222c0 5-4 8-9 8H43c-5 0-9-3-9-8z" />
        </clipPath>
      </defs>
      {over && (
        <ellipse
          className="tt-puddle"
          cx="80"
          cy="272"
          rx="70"
          ry="11"
          fill="#f2b43a"
        />
      )}
      <g clipPath="url(#tt-plain)">
        <rect
          className="tt-beer"
          x="0"
          y={top}
          width="160"
          height="260"
          fill="#f2b43a"
        />
        {level > 0.02 && (
          <rect
            x="0"
            y={top}
            width="160"
            height={Math.min(10, 250 - top)}
            fill="#fffaf0"
          />
        )}
      </g>
      <path
        d="M22 24h116l-12 222c0 5-4 8-9 8H43c-5 0-9-3-9-8z"
        fill="none"
        stroke="color-mix(in srgb, var(--ink, #151612) 70%, transparent)"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {over && (
        <g className="tt-over" aria-hidden="true">
          <path
            className="tt-foam"
            d="M18 26c0-12 12-16 22-12 6-9 22-9 28 0 8-8 24-8 30 0 8-6 22-3 24 12 3 3 0 8-4 8H22c-4 0-7-5-4-8z"
            fill="#fffaf0"
            stroke="#e8d9b5"
            strokeWidth="1.5"
          />
          <path
            className="tt-drip"
            d="M26 34V110"
            stroke="#f2b43a"
            strokeWidth="7"
            strokeLinecap="round"
            pathLength={1}
          />
          <path
            className="tt-drip d2"
            d="M134 34V150"
            stroke="#f2b43a"
            strokeWidth="7"
            strokeLinecap="round"
            pathLength={1}
          />
          <path
            className="tt-drip d3"
            d="M80 34V70"
            stroke="#f2b43a"
            strokeWidth="6"
            strokeLinecap="round"
            pathLength={1}
            opacity="0"
          />
        </g>
      )}
    </svg>
  );
}
