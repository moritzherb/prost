import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import Maexchen from './Maexchen';

const players = ['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('Max und Moritz: lifting the cup', () => {
  it('a double tap doesn’t skip who lost: the next round waits until the verdict has landed', async () => {
    const s = await show(
      <AppProvider>
        <Maexchen players={players as never} exit={() => {}} />
      </AppProvider>,
    );
    s.tap('Let’s go');
    s.tap('Shake');
    await s.wait(700);
    s.tap('Announce…');
    s.tap('65');
    s.tap('Announce 65');
    await s.wait(300);
    s.tap('Lift the cup');
    await s.wait(150);
    // The next round's button is where "Lift the cup" was.
    s.tap(/^New round: /);
    expect(s.text()).toContain('loses the round');
    await s.wait(1000);
    s.tap(/^New round: /);
    expect(s.text()).not.toContain('loses the round');
    await s.close();
  });
});
