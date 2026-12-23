import type { ReactNode } from 'react';
import Glyph from '../components/Glyph';
import { buzz, sfx } from '../lib/fx';

/** The red band over a shelf: what is sold on it. */
export const Ribbon = ({ children }: { children: ReactNode }) => (
  <h2 className="shop-ribbon">
    <span>{children}</span>
  </h2>
);

/**
 * One thing on a shelf of the Store or in the wallet: its name, its kind, a picture and what it costs
 * (or that it's yours). A button as long as a tap does something; `wide`: across the shelf.
 */
export function ShopCard({ name, kind, art, foot, owned, wide, className = '', onClick }: { name: ReactNode; kind?: ReactNode; art: ReactNode; foot?: ReactNode; owned?: boolean; wide?: boolean; className?: string; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick && {
        type: 'button' as const,
        onClick: () => {
          sfx.pop();
          buzz();
          onClick();
        },
      })}
      className={`shop-card${wide ? ' wide' : ''}${owned ? ' owned' : ''} ${className}`.trim()}
    >
      <span className="shop-card-name">{name}</span>
      {kind && <span className="shop-card-kind">{kind}</span>}
      <span className="shop-card-art">{art}</span>
      {foot && (
        <span className="shop-card-foot">
          {owned && <Glyph name="check" />}
          {foot}
        </span>
      )}
    </Tag>
  );
}
