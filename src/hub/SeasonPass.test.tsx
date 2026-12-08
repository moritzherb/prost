import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cleanSeason } from '../progress/season';
import { LevelRow } from './SeasonPass';

const season = cleanSeason({
  id: 's1',
  name: 'S',
  starts_at: '2027-01-01T00:00:00Z',
  ends_at: '2027-02-26T00:00:00Z',
  xp_per_game: 10,
  levels: [{ xp: 10, free: { item: 'a' }, premium: { item: 'b' } }, { xp: 50, free: { item: 'c' }, premium: null }],
  xp: 20,
  claims: [{ level: 0, track: 'free' }],
})!;
const row = (index: number, premiumTrack: boolean) =>
  renderToStaticMarkup(<LevelRow level={season.levels[index]} index={index} season={season} premiumTrack={premiumTrack} busy={false} onClaim={() => undefined} />);

describe('season pass levels', () => {
  it('shows a claimed free reward and a locked premium one to a free player', () => {
    const html = row(0, false);
    expect(html).toContain('a ✓');
    expect(html).toContain('premium-locked');
    expect(html).not.toContain('Claim b');
  });

  it('offers the premium reward of a level already reached once unlocked', () => {
    expect(row(0, true)).toContain('Claim b');
  });

  it('shows a level not reached without a claim button', () => {
    const html = row(1, true);
    expect(html).not.toContain('Claim');
    expect(html).toContain('pass-cell empty');
  });
});
