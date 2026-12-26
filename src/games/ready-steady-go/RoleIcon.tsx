import type { ReactNode } from 'react';
import type { Role } from './logic';

const HAND = 'M6.4 45.5c-2.4 0-4.4-2-4.4-4.4v-8.7c0-3.9 5.6-3.9 5.6 0v2.3h11.8c3.5 0 3.5 5 0 5h-1.4c1.9 2 .8 5.8-2.4 5.8z';
const GLASS = 'M9.5 3.5h29c1 0 1.7.8 1.6 1.8l-3.3 36.4c-.2 1.7-1.5 2.8-3.2 2.8H14.4c-1.7 0-3-1.1-3.2-2.8L7.9 5.3c-.1-1 .6-1.8 1.6-1.8z';

/** What each drawing looks like in one colour (its edge) and painted (its faces). 48 x 48. */
const DRAWINGS: Record<Role, { edge: string; shape: ReactNode; paint: ReactNode }> = {
  // Thinking: a die for a head, one brow up, the eyes to the side, a hand at the chin.
  choose: {
    edge: '#5b3fb0',
    shape: (
      <>
        <rect x="7" y="3" width="37" height="36" rx="10" />
        <path d={HAND} />
      </>
    ),
    paint: (
      <>
        <rect x="7" y="3" width="37" height="36" rx="10" fill="#a98bff" />
        <g fill="none" stroke="#23154d" strokeWidth="3" strokeLinecap="round">
          <path d="M14 14.4h7.6M28.6 10.2l8.4-1.4M24 30.2h11" />
        </g>
        <g fill="#23154d">
          <circle cx="20" cy="20.6" r="2.9" />
          <circle cx="34.4" cy="19.4" r="2.9" />
        </g>
        <path d={HAND} fill="#d9ccff" stroke="#a98bff" strokeWidth="1.8" strokeLinejoin="round" />
      </>
    ),
  },
  buy: {
    edge: '#1b7a3d',
    shape: <Dollar />,
    paint: (
      <g color="#3fbf69">
        <Dollar />
      </g>
    ),
  },
  // Empty: only a little foam left on its floor.
  drink: {
    edge: '#7f9fb1',
    shape: <path d={GLASS} />,
    paint: (
      <>
        <path d={GLASS} fill="#b9d2df" />
        <path d="M14 7.5h20l-2.7 30.2H16.7z" fill="#5d7f92" />
        <path d="M16.3 33.4q2.2-1.8 4.4 0t4.2 0 4.2 0 2.6-.4l-.4 4.7H16.7z" fill="#fff4da" />
        <path d="M18.4 11.5l1.5 17" stroke="#e8f4fa" strokeWidth="2.6" strokeLinecap="round" />
      </>
    ),
  },
};

function Dollar() {
  return (
    <g fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round">
      <path d="M33.6 15.6c-1.4-3.7-5-5.6-9.4-5.6-5.5 0-9.6 2.8-9.6 7.1 0 9.5 19.3 4.7 19.3 13.9 0 4.3-4.3 7-9.8 7-4.9 0-8.7-2-10.1-5.8" />
      <path d="M24 4v40" strokeWidth="5" />
    </g>
  );
}

/** How far the layers between the two faces stand off the middle (px): together they are its thickness. */
const EDGE = [-2, -1, 0, 1, 2];

/**
 * What a box stands for, turning over it for good like a thing dropped in Minecraft: a flat drawing
 * with a thick edge, up and down a little, its shadow under it. The phone's animator turns it (CSS).
 */
export default function RoleIcon({ role }: { role: Role }) {
  const { edge, shape, paint } = DRAWINGS[role];
  const layer = (key: string, z: number, children: ReactNode) => (
    <svg key={key} viewBox="0 0 48 48" style={{ transform: `translateZ(${z}px)`, color: edge }} fill="currentColor">
      {children}
    </svg>
  );
  return (
    <span className="rsg-item" aria-hidden="true">
      <span className="rsg-item-lift">
        <span className="rsg-item-turn">
          {layer('back', -3, paint)}
          {EDGE.map((z) => layer(`${z}`, z, shape))}
          {layer('front', 3, paint)}
          {/* Seen exactly from the side the layers have no width: this is the edge then. */}
          <i style={{ background: edge }} />
        </span>
      </span>
    </span>
  );
}

/** The same drawing small and still, beside a number. */
export const RoleMark = ({ role }: { role: Role }) => <svg viewBox="0 0 48 48">{DRAWINGS[role].paint}</svg>;
