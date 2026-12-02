import { useId } from 'react';
import { throwLook, THROW_LOOKS } from '../../premium/cosmetics';
import type { Pose } from './logic';

type ThrowLook = (typeof THROW_LOOKS)[string];

/*
 * The two little rubber pigs, seen from above the table, like the ones in the box: plump,
 * matt pink rubber, short snout, ears folded forward, stubby trotters, a curly tail, and a black
 * dot on one side. Lying on a side shows the profile (with or without the dot); on the back
 * shows the belly with the trotters up; standing shows the back; on the snout and on snout
 * and ear show the profile tipped over.
 */

interface Paint {
  body: string;
  shade: string;
  limb: string;
}

/** The rubber's paint: pink pigs, or a Premium throw character (same shape, same odds, premium/cosmetics.ts). */
function Defs({ id, look }: { id: string; look: ThrowLook }) {
  return (
    <defs>
      {/* Matt rubber: soft light from the top left, no shine, a little deeper towards the edges. */}
      <radialGradient id={`${id}b`} cx="0.4" cy="0.34" r="0.85">
        <stop offset="0" stopColor={look.body[0]} />
        <stop offset="0.55" stopColor={look.body[1]} />
        <stop offset="1" stopColor={look.body[2]} />
      </radialGradient>
      {/* The cow's spots go on its body as a pattern over the rubber (the others use the rubber itself, as always). */}
      {look.spots && (
        <pattern id={`${id}p`} patternUnits="userSpaceOnUse" width="120" height="84">
          <rect width="120" height="84" fill={`url(#${id}b)`} />
          <g fill={look.spots}>
            <ellipse cx="44" cy="34" rx="11" ry="8" />
            <ellipse cx="74" cy="52" rx="9" ry="6" />
            <ellipse cx="62" cy="24" rx="6" ry="4" />
          </g>
        </pattern>
      )}
      <radialGradient id={`${id}l`} cx="0.4" cy="0.3" r="0.9">
        <stop offset="0" stopColor={look.limb[0]} />
        <stop offset="1" stopColor={look.limb[1]} />
      </radialGradient>
      <radialGradient id={`${id}s`} cx="0.4" cy="0.35" r="0.75">
        <stop offset="0" stopColor={look.snout[0]} />
        <stop offset="1" stopColor={look.snout[1]} />
      </radialGradient>
    </defs>
  );
}

/** Lying on a side: the profile, facing right. */
function Profile({ dot, p, s }: { dot: boolean; p: Paint; s: string }) {
  return (
    <>
      {/* Curly tail */}
      <path d="M21 39c-7-2-8-10-2-11 5-1 5 6 0 7" fill="none" stroke="#d9738f" strokeWidth="2.8" strokeLinecap="round" />
      {/* Far legs, a bit darker */}
      <ellipse cx="38" cy="60" rx="6" ry="9" fill={p.shade} />
      <ellipse cx="72" cy="61" rx="6" ry="9" fill={p.shade} />
      {/* Plump body and head in one */}
      <path d="M24 42c0-15 15-24 36-24 18 0 30 6 37 14 4 5 6 9 6 13 0 10-12 18-31 19H48c-15 0-24-9-24-22z" fill={p.body} />
      {/* Near legs */}
      <ellipse cx="45" cy="64" rx="6.5" ry="9" fill={p.limb} />
      <ellipse cx="79" cy="64" rx="6.5" ry="9" fill={p.limb} />
      <ellipse cx="45" cy="71" rx="5" ry="2.4" fill="#b85676" />
      <ellipse cx="79" cy="71" rx="5" ry="2.4" fill="#b85676" />
      {/* Snout: a short flat disc */}
      <ellipse cx="104" cy="44" rx="6" ry="9.5" fill={s} />
      <ellipse cx="106.5" cy="44" rx="3.2" ry="7" fill="#f7b3c3" />
      <ellipse cx="106" cy="40.5" rx="1.2" ry="2" fill="#9b3e58" />
      <ellipse cx="106" cy="47.5" rx="1.2" ry="2" fill="#9b3e58" />
      {/* Ear folded forward */}
      <path d="M82 23c4-8 12-11 16-8-1 7-6 12-13 14z" fill={p.limb} />
      <path d="M85 23c3-5 8-7 11-6-1 4-4 8-9 9z" fill="#f7b8c8" />
      {/* Eye */}
      <circle cx="93" cy="34" r="2.3" fill="#2a1a1e" />
      <circle cx="93.7" cy="33.3" r="0.7" fill="#fff" />
      {dot && <circle cx="56" cy="44" r="6.5" fill="#15130f" />}
    </>
  );
}

/** Standing on its trotters: the back from above, head to the right. */
function Back({ p, s }: { p: Paint; s: string }) {
  return (
    <>
      <path d="M17 40c-7-3-6-11 0-10 5 1 3 7-2 6" fill="none" stroke="#d9738f" strokeWidth="2.8" strokeLinecap="round" />
      <ellipse cx="34" cy="21" rx="6" ry="4" fill={p.shade} />
      <ellipse cx="34" cy="59" rx="6" ry="4" fill={p.shade} />
      <ellipse cx="74" cy="20" rx="6" ry="4" fill={p.shade} />
      <ellipse cx="74" cy="60" rx="6" ry="4" fill={p.shade} />
      <path d="M22 40c0-13 15-21 36-21 20 0 34 7 40 15 2 3 2 9 0 12-6 8-20 15-40 15-21 0-36-8-36-21z" fill={p.body} />
      <ellipse cx="104" cy="40" rx="5" ry="8.5" fill={s} />
      <path d="M86 28c3-8 10-11 14-8-2 6-7 10-13 11z" fill={p.limb} />
      <path d="M86 52c3 8 10 11 14 8-2-6-7-10-13-11z" fill={p.limb} />
    </>
  );
}

/** On its back: belly up, trotters in the air. */
function Belly({ p, s }: { p: Paint; s: string }) {
  return (
    <>
      <path d="M22 40c0-13 15-21 36-21 20 0 34 7 40 15 2 3 2 9 0 12-6 8-20 15-40 15-21 0-36-8-36-21z" fill={p.body} />
      <ellipse cx="58" cy="40" rx="27" ry="13" fill="#fdd6df" opacity="0.8" />
      {[44, 56, 68].map((x) => (
        <g key={x}>
          <circle cx={x} cy="35" r="1.4" fill="#d9738f" />
          <circle cx={x} cy="45" r="1.4" fill="#d9738f" />
        </g>
      ))}
      {/* Trotters up, seen from above: four round stubs with dark tips. */}
      {[
        [38, 24],
        [76, 23],
        [38, 56],
        [76, 57],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="7" fill={p.limb} />
          <circle cx={x} cy={y} r="3.6" fill="#b85676" />
        </g>
      ))}
      <ellipse cx="104" cy="40" rx="5" ry="8.5" fill={s} />
      <path d="M17 40c-6-2-6-9 0-9 4 0 3 6-2 5" fill="none" stroke="#d9738f" strokeWidth="2.8" strokeLinecap="round" />
    </>
  );
}

export default function Pig({ pose, className = '' }: { pose: Pose; className?: string }) {
  const id = `pig${useId().replace(/:/g, '')}`;
  const look = throwLook();
  const p: Paint = { body: look.spots ? `url(#${id}p)` : `url(#${id}b)`, shade: look.outline, limb: `url(#${id}l)` };
  const s = `url(#${id}s)`;
  // On the snout, or on snout and ear: the profile tipped over onto its nose.
  const tip = pose === 'snout' ? 'rotate(62 60 42)' : pose === 'jowl' ? 'rotate(124 60 42)' : undefined;
  return (
    <svg className={`sw-pig ${className}`} viewBox="0 0 120 84" aria-hidden>
      <Defs id={id} look={look} />
      <g transform={tip}>
        {pose === 'back' ? (
          <Belly p={p} s={s} />
        ) : pose === 'standing' ? (
          <Back p={p} s={s} />
        ) : (
          // The side without the dot is the other side: the mirrored profile.
          <g transform={pose === 'side' ? 'translate(120 0) scale(-1 1)' : undefined}>
            <Profile dot={pose !== 'side'} p={p} s={s} />
          </g>
        )}
      </g>
    </svg>
  );
}
