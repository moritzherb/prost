import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cleanSeason } from '../progress/season';
import { LevelRow, PassTrack, rewardName } from './SeasonPass';

const season = cleanSeason({
  id: 's1',
  name: 'S',
  starts_at: '2027-01-01T00:00:00Z',
  ends_at: '2027-02-26T00:00:00Z',
  levels: [{ xp: 10, free: { item: 'a' }, premium: { item: 'b', rarity: 'legendary' } }, { xp: 50, free: { item: 'c' }, premium: null }],
  xp: 20,
  claims: [{ level: 0, track: 'free' }],
})!;
const row = (index: number, premiumTrack: boolean) =>
  renderToStaticMarkup(<LevelRow level={season.levels[index]} index={index} season={season} premiumTrack={premiumTrack} busy={false} onClaim={() => undefined} />);

describe('season pass levels', () => {
  it('shows a claimed free reward and a locked premium one to a free player', () => {
    const html = row(0, false);
    expect(html).toMatch(/pass-cell free claimed[^"]*">.*Claimed ✓/);
    expect(html).toContain('premium-locked');
    expect(html).not.toContain('ready');
  });

  it('offers the premium reward of a level already reached once unlocked', () => {
    expect(row(0, true)).toMatch(/<button[^>]*class="pass-cell premium ready legendary"[^>]*>.*Claim</);
  });

  it('shows a level not reached with its XP and without a claim button', () => {
    const html = row(1, true);
    expect(html).not.toContain('ready');
    expect(html).toContain('50 XP');
    expect(html).toContain('pass-cell premium empty');
    expect(html).toContain('pass-row next');
  });

  it('names a placeholder reward by its rarity', () => {
    expect(rewardName({ item: 'premium-10', rarity: 'legendary' })).toBe('Legendary reward');
    expect(rewardName({ item: 'x' })).toBe('x');
  });

  it('draws both pipes, the premium one dimmed when locked, with a row per level', () => {
    const html = renderToStaticMarkup(<PassTrack season={season} premiumTrack={false} busy={false} fresh={new Set()} onClaim={() => undefined} />);
    expect(html).toContain('pass-pipe free');
    expect(html).toContain('pass-pipe premium locked');
    expect(html).toContain('--rows:2');
    expect(html.match(/class="pass-row[ "]/g)).toHaveLength(2);
  });
});
