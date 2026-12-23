import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('the quit dialog', () => {
  it('offers only Quit game and Keep playing, in every game (Party too)', () => {
    const play = read('screens/Play.tsx');
    expect(play).not.toContain('Back to menu');
    expect(play).toContain("closeLabel={t('Keep playing')}");
    expect(play).toContain("{t('Quit game')}");
    expect(read('games/party/Party.tsx')).not.toContain('useBackToMenu');
  });
});
