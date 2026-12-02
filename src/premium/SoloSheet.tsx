import { useState, type ReactNode } from 'react';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import { t } from '../i18n';
import type { Card } from '../lib/cards';
import { shuffle } from '../lib/random';
import type { FeatureId } from './catalog';
import { Locked } from './PremiumLock';
import PresetShelf from './PresetShelf';
import { savePreset } from './presets';
import { LooksButton, useMay } from './RulesBits';
import { cardCode, dayKey, parseCards, seededShuffle, statsOf, weekKey } from './solo';

/** How a solitaire starts: free play, today's or this week's cards, or a challenge (its cards and rules). */
export type SoloStart<R> = { kind: 'free' } | { kind: 'daily' } | { kind: 'weekly' } | { kind: 'challenge'; cards: Card[]; rules: R };

export interface Challenge<R> {
  rules: R;
  /** The cards in dealing order, as codes (AS 10H …). */
  cards: string;
}

/** The deck of a start: today's or this week's order (the same for everyone), a challenge's cards then the rest in a fixed order, or shuffled. */
export function deckOf<R>(game: string, how: SoloStart<R>, all: Card[]): Card[] {
  if (how.kind === 'daily') return seededShuffle(all, `${game}:${dayKey()}`);
  if (how.kind === 'weekly') return seededShuffle(all, `${game}:${weekKey()}`);
  if (how.kind === 'challenge') {
    const given = how.cards.filter((c) => all.some((a) => a.value === c.value && a.suit === c.suit));
    const rest = all.filter((a) => !given.some((c) => c.value === a.value && c.suit === a.suit));
    return [...given, ...seededShuffle(rest, given.map(cardCode).join(''))];
  }
  return shuffle(all);
}

/** The cards are dealt from the end: a challenge's first card is dealt first. */
export const dealOrder = (cards: Card[]) => [...cards].reverse();

/**
 * A solitaire's Premium sheet: its own settings (children), daily and weekly challenges, challenges
 * of your own (saved, shared), personal records, and the card looks. Each part locked on its own.
 */
export default function SoloSheet<R>({
  game,
  open,
  onClose,
  title,
  features,
  rules,
  cleanRules,
  allCards,
  onPlay,
  children,
}: {
  game: string;
  open: boolean;
  onClose: () => void;
  title: string;
  features: { daily: FeatureId; challenges: FeatureId; stats?: FeatureId };
  /** The settings now (saved with a new challenge). */
  rules: R;
  cleanRules: (raw: unknown) => R;
  /** Every card of the deck for these settings (for a random challenge). */
  allCards: (r: R) => Card[];
  onPlay: (how: SoloStart<R>) => void;
  children: ReactNode;
}) {
  const may = useMay();
  const [editing, setEditing] = useState<{ id: string | null; name: string; c: Challenge<R> } | null>(null);
  const spec = {
    game,
    kind: 'challenge',
    data: (raw: unknown) => {
      const r = raw as Partial<Challenge<unknown>> | null;
      const cards = typeof r?.cards === 'string' ? r.cards.slice(0, 400) : '';
      return r && typeof r === 'object' && parseCards(cards) ? { rules: cleanRules(r.rules), cards } : null;
    },
  };
  const play = (how: SoloStart<R>) => {
    onClose();
    onPlay(how);
  };
  const stats = statsOf(game);
  const parsed = editing ? parseCards(editing.c.cards) : null;

  return (
    <Sheet open={open} onClose={onClose} tall title={title} closeLabel={t('Done')}>
      {children}

      <section className="section">
        <h3 className="section-title">{t('Challenges')}</h3>
        {may(features.daily) ? (
          <div className="preset-actions">
            <BigButton variant="light" onClick={() => play({ kind: 'daily' })}>
              {t('Today’s cards')}
            </BigButton>
            <BigButton variant="light" onClick={() => play({ kind: 'weekly' })}>
              {t('This week’s cards')}
            </BigButton>
          </div>
        ) : (
          <Locked feature={features.daily} locked className="preset-locked">
            <span className="preset-locked-title">{t('The same cards for everyone, today or this week')}</span>
          </Locked>
        )}
        <PresetShelf
          feature={features.challenges}
          spec={spec}
          title={t('Challenges of your own')}
          onPick={(p) => {
            const cards = parseCards(p.data.cards);
            if (cards) play({ kind: 'challenge', cards, rules: p.data.rules });
          }}
          onEdit={(p) => setEditing(p ? { id: p.id, name: p.name, c: p.data } : { id: null, name: t('Our challenge'), c: { rules, cards: shuffle(allCards(rules)).map(cardCode).join(' ') } })}
        />
      </section>

      {features.stats && (
        <section className="section">
          <h3 className="section-title">{t('Personal records')}</h3>
          {may(features.stats) ? (
            <div className="panel nf-opts no-rounds solo-stats">
              <span>{t('Games: {n}', { n: stats.plays })}</span>
              <span>{t('Wins: {n} ({rate}%)', { n: stats.wins, rate: stats.rate })}</span>
              <span>{stats.best == null ? t('Best: –') : t('Best: {n} cards left', { n: stats.best })}</span>
              <span>{t('Winning streak: {n} (best {best})', { n: stats.streak, best: stats.bestStreak })}</span>
            </div>
          ) : (
            <Locked feature={features.stats} locked className="preset-locked">
              <span className="preset-locked-title">{t('Win rate, best result, streaks')}</span>
            </Locked>
          )}
        </section>
      )}
      <LooksButton />

      {editing && (
        <Sheet
          open
          onClose={() => setEditing(null)}
          title={editing.id ? t('Change the challenge') : t('New challenge')}
          closeLabel={t('Cancel')}
          action={
            <BigButton
              disabled={!editing.name.trim() || !parsed || parsed.length < 8}
              onClick={() => {
                const id = editing.id ?? `ch-${Date.now().toString(36)}`;
                if (savePreset({ v: 1, id, game, kind: 'challenge', name: editing.name, data: editing.c, updatedAt: Date.now() })) setEditing(null);
              }}
            >
              {t('Save')}
            </BigButton>
          }
        >
          <div className="nf-editor">
            <input className="friends-input preset-input" value={editing.name} maxLength={40} placeholder={t('Name')} aria-label={t('Name')} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <textarea
              className="friends-input preset-input kc-rule-text"
              value={editing.c.cards}
              rows={6}
              aria-label={t('The cards, in dealing order')}
              onChange={(e) => setEditing({ ...editing, c: { ...editing.c, cards: e.target.value } })}
            />
            <p className={`nf-opt-note on${parsed && parsed.length >= 8 ? '' : ' bad'}`}>
              {parsed ? t('{n} cards in this order, the rest after them in a fixed order. Codes like AS, 10H, QD.', { n: parsed.length }) : t('Codes like AS, 10H, QD, each card once.')}
            </p>
            <button type="button" className="text-btn" onClick={() => setEditing({ ...editing, c: { ...editing.c, cards: shuffle(allCards(editing.c.rules)).map(cardCode).join(' ') } })}>
              {t('Shuffle the cards')}
            </button>
            <p className="nf-opt-note on">{t('The challenge keeps the settings set now.')}</p>
          </div>
        </Sheet>
      )}
    </Sheet>
  );
}
