import { GameGlyph } from '../home/AppIcon';
import { findGame, GAMES } from '../games/registry';
import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import { FEATURES, unlocked, type FeatureId } from '../premium/catalog';
import { openPaywall } from '../premium/paywallStore';
import { useEntitlements } from '../premium/store';
import { HubPage, HubRow, HubSection } from './HubPage';

/** The daily and weekly challenges: Bus Driver's is free, the others are Premium modes (null: free). */
const CHALLENGES: { game: string; feature: FeatureId | null }[] = [
  { game: 'bus-driver', feature: null },
  { game: 'number-flip', feature: 'number-flip.daily' },
  { game: 'beat-the-deck', feature: 'beat-the-deck.daily' },
  { game: 'accordion', feature: 'accordion.daily' },
];

/** Each game's Premium features, in the catalog's order (the Hub's own entries are not a game's). */
export function premiumByGame() {
  const by = new Map<string, FeatureId[]>();
  for (const id of Object.keys(FEATURES) as FeatureId[]) {
    const area = FEATURES[id].area;
    if (!findGame(area)) continue;
    by.set(area, [...(by.get(area) ?? []), id]);
  }
  return [...by].map(([game, features]) => ({ game: findGame(game)!, features }));
}

/** Discover (spec §7.2, 1): every game to start, the challenges, and what Premium adds to each game. */
export default function Discover() {
  const owned = useEntitlements();
  const open = (game: string, feature: FeatureId | null) => (feature && !unlocked(feature, owned) ? openPaywall(feature) : navigate(paths.game(game), paths.hub('discover')));
  return (
    <HubPage title={t('Discover')} lead={t('Find your next game: all the games, today’s challenges and what Premium adds to each one.')}>
      <HubSection title={t('Play')}>
        <HubRow icon="play" label={t('All games')} hint={t('{n} games', { n: GAMES.length })} onClick={() => navigate(paths.games(), paths.hub('discover'))} />
      </HubSection>

      <HubSection title={t('Progress')}>
        <HubRow icon="medal" label={t('Achievements')} hint={t('Badges and titles for playing')} onClick={() => navigate(paths.hub('achievements'), paths.hub('discover'))} />
        <HubRow icon="trophy" label={t('Season Pass')} hint={t('Rewards for the games you finish')} onClick={() => navigate(paths.hub('pass'), paths.hub('discover'))} />
        <HubRow icon="cart" label={t('Store')} hint={t('Premium, No Ads, season passes and packs')} onClick={() => navigate(paths.hub('store'), paths.hub('discover'))} />
      </HubSection>

      <HubSection title={t('Challenges')} note={t('The same cards or dice for everyone who plays that day or week. Your best stays on this phone.')}>
        {CHALLENGES.map(({ game, feature }) => {
          const g = findGame(game);
          if (!g) return null;
          return (
            <HubRow
              key={game}
              icon={<GameGlyph game={g} />}
              label={t(g.name)}
              hint={t(feature ? FEATURES[feature].name : 'Daily challenge')}
              locked={!!feature && !unlocked(feature, owned)}
              onClick={() => open(game, feature)}
            />
          );
        })}
      </HubSection>

      <HubSection title={t('Premium modes and packs')}>
        {premiumByGame().map(({ game, features }) => (
          <HubRow
            key={game.id}
            icon={<GameGlyph game={game} />}
            label={t(game.name)}
            hint={features.map((f) => t(FEATURES[f].name)).join(' · ')}
            locked={!unlocked(features[0], owned)}
            onClick={() => open(game.id, features[0])}
          />
        ))}
      </HubSection>
    </HubPage>
  );
}
