import { expect, it, vi } from 'vitest';
import { show } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import FieldCard from './FieldCard';
import { field } from './fields';

it('Choose one on a board with nothing to choose (a board of your own) still goes on', async () => {
  const lander = { id: 'a', name: 'Anna', avatar: '🙂', color: '#ffd23f' };
  const ben = { ...lander, id: 'b', name: 'Ben' };
  const fields = [field('start'), field('choose'), field('roll-again'), field('goal')];
  const done = vi.fn();
  const s = await show(
    <AppProvider>
      <FieldCard field={fields[1]} pos={1} g={{ fields, pawns: {}, order: ['a', 'b'], dir: 1 } as never} players={[lander, ben]} lander={lander} onDone={done} onChoose={() => {}} onCross={async () => {}} />
    </AppProvider>,
  );
  s.tap('Done');
  expect(done).toHaveBeenCalledWith({ then: 'next' });
  await s.close();
});
