import { useState } from 'react';
import { t, tx } from '../i18n';
import type { GlyphName } from '../lib/glyphs';
import Collection from '../premium/Collection';
import type { CosmeticCategory } from '../premium/cosmetics';
import { HubPage, HubRow, HubSection } from './HubPage';

/** The whole collection, grouped as the games use it. Each group opens the gallery (premium/Collection.tsx). */
const GROUPS: { id: string; icon: GlyphName; name: string; hint: string; categories: CosmeticCategory[] }[] = [
  { id: 'cards', icon: 'cards', name: tx('Cards'), hint: tx('Card backs and how a drawn card shows itself'), categories: ['card-back', 'reveal'] },
  { id: 'tables', icon: 'dice', name: tx('Dice, tables & worlds'), hint: tx('Dice, tables, the Number Flip box and the Party worlds'), categories: ['dice', 'table', 'box', 'party-world'] },
  { id: 'party', icon: 'party', name: tx('Party games'), hint: tx('Wheels, card designs and quiz designs'), categories: ['wheel', 'talk-card', 'quiz'] },
  { id: 'boards', icon: 'swords', name: tx('Boards & figures'), hint: tx('Tic Tac Toe boards, Spellbound cards and throw characters'), categories: ['ttt', 'fantasy', 'throw'] },
  { id: 'race', icon: 'flag', name: tx('Horse Race'), hint: tx('Figures, tracks and commentators'), categories: ['race-figure', 'race-track', 'race-show'] },
];

/** Collection & Studio (spec §7.2, 5): every design there is, free and Premium, and what's picked. */
export default function CollectionArea() {
  const [open, setOpen] = useState<string | null>(null);
  const group = GROUPS.find((g) => g.id === open);
  return (
    <HubPage title={t('Collection & Studio')} lead={t('Every design in prost!: pick the one each game uses. Premium designs show with a lock.')}>
      <HubSection>
        {GROUPS.map((g) => (
          <HubRow key={g.id} icon={g.icon} label={t(g.name)} hint={t(g.hint)} onClick={() => setOpen(g.id)} />
        ))}
      </HubSection>
      <Collection open={!!group} onClose={() => setOpen(null)} categories={group?.categories ?? []} title={group ? t(group.name) : ''} />
    </HubPage>
  );
}
