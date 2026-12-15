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
  /** Which animal: the same plump rubber figure, drawn as a pig, cow, duck or frog (same odds). */
  kind: ThrowLook['kind'];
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
  const k = p.kind;
  const tipColor = k === 'cow' ? '#3a2c2c' : k === 'duck' ? '#d9781a' : k === 'frog' ? '#2f7a28' : '#b85676';
  return (
    <>
      {/* Tail */}
      {k === 'pig' && <path d="M26 40c-7-2-8-10-2-11 5-1 5 6 0 7" fill="none" stroke="#d9738f" strokeWidth="2.8" strokeLinecap="round" />}
      {k === 'cow' && (
        <>
          <path d="M24 38c-9 2-12 9-10 18" fill="none" stroke="#9b958a" strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="14" cy="58" rx="3.2" ry="6" fill="#2b2b30" />
        </>
      )}
      {k === 'duck' && <path d="M26 40c-9-3-12-13-8-18 6 2 10 8 11 15z" fill={p.body} stroke={p.shade} strokeWidth="1.2" />}
      {/* Far legs, a bit darker */}
      <ellipse cx="38" cy="60" rx="6" ry="9" fill={p.shade} />
      <ellipse cx="72" cy="61" rx="6" ry="9" fill={p.shade} />
      {/* Plump body and head in one */}
      <path d="M24 42c0-15 15-24 36-24 18 0 30 6 37 14 4 5 6 9 6 13 0 10-12 18-31 19H48c-15 0-24-9-24-22z" fill={p.body} />
      {k === 'duck' && (
        <>
          {/* Folded wing */}
          <path d="M34 44c4-10 18-14 30-10 4 9-2 20-16 22-8 0-14-4-14-12z" fill="#f2c322" stroke={p.shade} strokeWidth="1.3" />
          <path d="M42 50c6 1 12-2 16-7M40 45c6-1 11-4 14-8" fill="none" stroke={p.shade} strokeWidth="1" strokeLinecap="round" />
        </>
      )}
      {k === 'frog' && <ellipse cx="62" cy="58" rx="30" ry="9" fill="#d9f2a6" opacity="0.75" />}
      {/* Near legs */}
      <ellipse cx="45" cy="64" rx="6.5" ry="9" fill={p.limb} />
      <ellipse cx="79" cy="64" rx="6.5" ry="9" fill={p.limb} />
      {/* Toes, hooves or pads */}
      {k === 'duck' ? (
        <>
          <path d="M37 72h17l-3-4h-11z M71 72h17l-3-4h-11z" fill={tipColor} />
        </>
      ) : (
        <>
          <ellipse cx="45" cy="71" rx="5" ry="2.4" fill={tipColor} />
          <ellipse cx="79" cy="71" rx="5" ry="2.4" fill={tipColor} />
        </>
      )}
      {/* Muzzle, bill or mouth */}
      {k === 'pig' && (
        <>
          <ellipse cx="104" cy="44" rx="6" ry="9.5" fill={s} />
          <ellipse cx="106.5" cy="44" rx="3.2" ry="7" fill="#f7b3c3" />
          <ellipse cx="106" cy="40.5" rx="1.2" ry="2" fill="#9b3e58" />
          <ellipse cx="106" cy="47.5" rx="1.2" ry="2" fill="#9b3e58" />
        </>
      )}
      {k === 'cow' && (
        <>
          <ellipse cx="104" cy="46" rx="8" ry="11" fill={s} />
          <ellipse cx="108" cy="46" rx="3.6" ry="8" fill="#f2b4aa" />
          <ellipse cx="108" cy="41" rx="1.3" ry="2.2" fill="#8a4b44" />
          <ellipse cx="108" cy="51" rx="1.3" ry="2.2" fill="#8a4b44" />
        </>
      )}
      {k === 'duck' && (
        <>
          <path d="M98 40c8-3 18-1 22 4-4 5-14 7-22 5z" fill="#ff9d2e" stroke="#d9781a" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M99 45c7 1 14 0 20-1" fill="none" stroke="#d9781a" strokeWidth="1.1" strokeLinecap="round" />
          <ellipse cx="110" cy="42" rx="1.2" ry="0.9" fill="#a85a10" />
        </>
      )}
      {k === 'frog' && (
        <>
          <path d="M92 46c8 5 18 5 24 0" fill="none" stroke="#2f7a28" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="112" cy="41" rx="1.2" ry="1" fill="#2f7a28" />
        </>
      )}
      {/* Ear folded forward, horns, none on duck and frog */}
      {k === 'pig' && (
        <>
          <path d="M82 23c4-8 12-11 16-8-1 7-6 12-13 14z" fill={p.limb} />
          <path d="M85 23c3-5 8-7 11-6-1 4-4 8-9 9z" fill="#f7b8c8" />
        </>
      )}
      {k === 'cow' && (
        <>
          <path d="M88 18c-2-6 0-10 4-11 0 5 0 8-1 12z" fill="#f4ead2" stroke="#b9ad92" strokeWidth="1" />
          <path d="M78 26c-9-2-15 2-14 7 6 3 13 1 18-3z" fill={p.limb} />
          <path d="M76 28c-5-1-8 1-8 3 3 2 7 1 10-1z" fill="#f2b4aa" />
        </>
      )}
      {k === 'frog' && (
        <>
          <circle cx="86" cy="22" r="9" fill="#8fdb7d" stroke={p.shade} strokeWidth="1.3" />
          <circle cx="88" cy="22" r="5.2" fill="#fffbe6" />
          <circle cx="89.5" cy="22" r="2.6" fill="#15130f" />
        </>
      )}
      {/* Eye */}
      {k !== 'frog' && (
        <>
          <circle cx="93" cy="34" r="2.3" fill="#2a1a1e" />
          <circle cx="93.7" cy="33.3" r="0.7" fill="#fff" />
        </>
      )}
      {dot && <circle cx="56" cy="44" r="6.5" fill="#15130f" />}
    </>
  );
}

/** Standing on its trotters: the back from above, head to the right. */
function Back({ p, s }: { p: Paint; s: string }) {
  return (
    <>
      {p.kind === 'pig' && <path d="M24 40c-7-3-6-11 0-10 5 1 3 7-2 6" fill="none" stroke="#d9738f" strokeWidth="2.8" strokeLinecap="round" />}
      <ellipse cx="34" cy="21" rx="6" ry="4" fill={p.shade} />
      <ellipse cx="34" cy="59" rx="6" ry="4" fill={p.shade} />
      <ellipse cx="74" cy="20" rx="6" ry="4" fill={p.shade} />
      <ellipse cx="74" cy="60" rx="6" ry="4" fill={p.shade} />
      <path d="M22 40c0-13 15-21 36-21 20 0 34 7 40 15 2 3 2 9 0 12-6 8-20 15-40 15-21 0-36-8-36-21z" fill={p.body} />
      {p.kind === 'pig' && (
        <>
          <ellipse cx="102" cy="40" rx="5" ry="8.5" fill={s} />
          <path d="M86 28c3-8 10-11 14-8-2 6-7 10-13 11z" fill={p.limb} />
          <path d="M86 52c3 8 10 11 14 8-2-6-7-10-13-11z" fill={p.limb} />
        </>
      )}
      {p.kind === 'cow' && (
        <>
          <ellipse cx="104" cy="40" rx="6.5" ry="9.5" fill={s} />
          <path d="M88 26c-2-7 2-11 6-10-1 5-2 8-4 11zM88 54c-2 7 2 11 6 10-1-5-2-8-4-11z" fill="#f4ead2" stroke="#b9ad92" strokeWidth="1" />
          <ellipse cx="84" cy="22" rx="9" ry="4.5" fill={p.limb} />
          <ellipse cx="84" cy="58" rx="9" ry="4.5" fill={p.limb} />
          <path d="M24 40h-14" stroke="#9b958a" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {p.kind === 'duck' && (
        <>
          <path d="M96 33c10-2 20 2 22 7-2 5-12 8-22 7z" fill="#ff9d2e" stroke="#d9781a" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M44 22c12-4 26-2 34 4-8 4-24 6-34 2zM44 58c12 4 26 2 34-4-8-4-24-6-34-2z" fill="#f2c322" stroke={p.shade} strokeWidth="1.2" />
          <path d="M22 40l-10-6v12z" fill={p.body} stroke={p.shade} strokeWidth="1.1" />
        </>
      )}
      {p.kind === 'frog' && (
        <>
          <circle cx="94" cy="28" r="8" fill="#8fdb7d" stroke={p.shade} strokeWidth="1.3" />
          <circle cx="96" cy="28" r="4.4" fill="#fffbe6" />
          <circle cx="97" cy="28" r="2.2" fill="#15130f" />
          <circle cx="94" cy="52" r="8" fill="#8fdb7d" stroke={p.shade} strokeWidth="1.3" />
          <circle cx="96" cy="52" r="4.4" fill="#fffbe6" />
          <circle cx="97" cy="52" r="2.2" fill="#15130f" />
        </>
      )}
    </>
  );
}

/** On its back: belly up, trotters in the air. */
function Belly({ p, s }: { p: Paint; s: string }) {
  return (
    <>
      <path d="M22 40c0-13 15-21 36-21 20 0 34 7 40 15 2 3 2 9 0 12-6 8-20 15-40 15-21 0-36-8-36-21z" fill={p.body} />
      <ellipse cx="58" cy="40" rx="27" ry="13" fill={{ pig: '#fdd6df', cow: '#fff4ef', duck: '#ffeea3', frog: '#e4f6b9' }[p.kind]} opacity="0.8" />
      {p.kind === 'pig' && [44, 56, 68].map((x) => (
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
          <circle cx={x} cy={y} r="3.6" fill={{ pig: '#b85676', cow: '#3a2c2c', duck: '#d9781a', frog: '#2f7a28' }[p.kind]} />
        </g>
      ))}
      {p.kind === 'pig' && (
        <>
          <ellipse cx="102" cy="40" rx="5" ry="8.5" fill={s} />
          <path d="M23 40c-6-2-6-9 0-9 4 0 3 6-2 5" fill="none" stroke="#d9738f" strokeWidth="2.8" strokeLinecap="round" />
        </>
      )}
      {p.kind === 'cow' && (
        <>
          <ellipse cx="104" cy="40" rx="6.5" ry="9.5" fill={s} />
          <ellipse cx="58" cy="44" rx="9" ry="6" fill="#f2b4aa" stroke="#d98f84" strokeWidth="1" />
          <path d="M23 40c-7 0-10 4-10 9" fill="none" stroke="#9b958a" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {p.kind === 'duck' && (
        <>
          <path d="M100 33c9-1 17 2 19 7-2 5-10 8-19 7z" fill="#ff9d2e" stroke="#d9781a" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M22 40l-10-6v12z" fill={p.body} stroke={p.shade} strokeWidth="1.1" />
        </>
      )}
      {p.kind === 'frog' && (
        <>
          <ellipse cx="58" cy="40" rx="24" ry="11" fill="#e4f6b9" opacity="0.9" />
          <path d="M96 34c6 4 6 10 0 14" fill="none" stroke="#2f7a28" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
    </>
  );
}

export default function Pig({ pose, className = '', lookId }: { pose: Pose; className?: string; lookId?: string }) {
  const id = `pig${useId().replace(/:/g, '')}`;
  const look = (lookId && THROW_LOOKS[lookId]) || throwLook();
  const p: Paint = { kind: look.kind, body: look.spots ? `url(#${id}p)` : `url(#${id}b)`, shade: look.outline, limb: `url(#${id}l)` };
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
