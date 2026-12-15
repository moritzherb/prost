// Screens shared by the private-hand room games: who plays (host), waiting (guests), the seats
// around the table and this phone's own hand.
import { useState, type CSSProperties, type ReactNode } from 'react';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import PlayingCard from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { cardName, type Card } from '../../lib/cards';
import { useCrewButton } from '../../lib/turn';
import { useRoom } from '../../net/RoomProvider';
import { canSeal } from '../../net/table';
import { OldApps } from '../../premium/RulesBits';
import { sameCard, toSeats, type Seat } from './seats';
import './Table.css';

/** Host: pick who plays and deal. Guests: wait for the host. */
export function Lobby({ emoji, title, kicker, lead, min, max, onDeal, children }: { emoji: string; title: string; kicker: string; lead: string | false; min: number; max: number; onDeal: (seats: Seat[]) => void; children?: ReactNode }) {
  const room = useRoom();
  const isHost = room.role === 'host';
  useCrewButton(isHost ? 'room' : null);
  // Hands go only to phones with sealed messages: an old app's gets none, so it isn't dealt in.
  const people = room.members.filter(canSeal);
  const [picked, setPicked] = useState<string[] | null>(null);
  if (!isHost) {
    const host = room.members.find((m) => m.host);
    return (
      <div className="bd">
        <div className="connecting">
          <div className="connecting-emoji">{emoji}</div>
          <h2 className="bd-title">{title}</h2>
          <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
        </div>
      </div>
    );
  }
  const chosen = (picked ?? people.slice(0, max).map((m) => m.id)).filter((id) => people.some((m) => m.id === id));
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id].slice(-max));
  const seats = toSeats(people.filter((m) => chosen.includes(m.id)));
  return (
    <div className="bd">
      <div className="bd-head center">
        <span className="kicker">{kicker}</span>
        <h2 className="bd-title big">{title}</h2>
        {lead && <p className="lead">{lead}</p>}
      </div>
      <h3 className="section-title no-fold">{t('Who plays?')}</h3>
      <OldApps members={room.members} />
      <div className="pick-grid">
        {people.map((m) => (
          <Tap key={m.id} className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online ? '' : ' offline'}`} style={{ '--chip': m.color } as CSSProperties} onClick={() => toggle(m.id)}>
            <span className="pick-chip-avatar">
              <Avatar name={m.name} color={m.color} photo={m.photo} />
            </span>
            <span className="pick-chip-name">{m.name}</span>
          </Tap>
        ))}
      </div>
      <p className="fine-print center">{t('Everyone else in the room watches.')}</p>
      {children}
      <div className="sticky-action">
        <BigButton size="xl" disabled={seats.length < min} onClick={() => onDeal(seats)}>
          {seats.length < min ? t('At least {n} players', { n: min }) : t('Deal the cards')}
        </BigButton>
      </div>
    </div>
  );
}

/** A guest that hasn't heard from the host yet. */
export function Connecting({ emoji, title }: { emoji: string; title: string }) {
  return (
    <div className="bd">
      <div className="connecting">
        <div className="connecting-emoji">{emoji}</div>
        <h2 className="bd-title">{title}</h2>
        <p className="lead">{t('Connecting to the host…')}</p>
      </div>
    </div>
  );
}

/** The players around the table: whose turn it is, and a short line under each. */
export function Seats({ seats, me, turn, sub, dim }: { seats: Seat[]; me: number; turn: number; sub: (i: number) => ReactNode; dim?: (i: number) => boolean }) {
  const room = useRoom();
  const photoOf = (id: string) => room.members.find((m) => m.id === id)?.photo;
  return (
    <div className="as-seats">
      {seats.map((s, i) => (
        <span key={s.id} className={`as-seat${turn === i ? ' turn' : ''}${dim?.(i) ? ' passed' : ''}`} style={{ '--chip': s.color } as CSSProperties}>
          <span className="as-seat-avatar">
            <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} />
          </span>
          <span className="as-seat-name">{i === me ? t('You') : s.name}</span>
          <span className="as-seat-sub">{sub(i)}</span>
        </span>
      ))}
    </div>
  );
}

/** This phone's hand, face up, to tap a card (`picked` is shown lifted). */
export function HandRow({ cards, picked, onPick, dim, label }: { cards: Card[]; picked?: Card | null; onPick?: (c: Card) => void; dim?: (c: Card) => boolean; label?: string }) {
  return (
    <div className="hh-hand" role="group" aria-label={label ?? t('Your cards')} style={{ '--n': cards.length } as CSSProperties}>
      {cards.map((c) => {
        const on = !!picked && sameCard(picked, c);
        return (
          <Tap
            key={`${c.value}${c.suit}`}
            className={`hh-card${on ? ' picked' : ''}${dim?.(c) ? ' dim' : ''}`}
            onClick={() => onPick?.(c)}
            disabled={!onPick}
            ariaLabel={cardName(c)}
          >
            <PlayingCard card={c} size="md" />
          </Tap>
        );
      })}
    </div>
  );
}

/** Cards by value, then suit: easier to read a hand. */
export const sortHand = (cards: Card[], aceLow = false) =>
  [...cards].sort((a, b) => (aceLow && a.value === 14 ? 1 : a.value) - (aceLow && b.value === 14 ? 1 : b.value) || a.suit.localeCompare(b.suit));
