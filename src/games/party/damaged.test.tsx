import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it } from 'vitest';
import { phone } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import { BOARDS, customBoards, toStored } from './boards';
import Party from './Party';

beforeEach(() => phone.clear());

const open = () =>
  renderToStaticMarkup(
    <AppProvider>
      <Party players={['Anna', 'Ben'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }))} exit={() => {}} />
    </AppProvider>,
  );

it('Party opens with a damaged list of pawns', () => {
  phone.set('prost:party-pawns', 'null');
  expect(open()).toContain('Classic');
});

it('a board of your own with damaged water keeps the rest and Party still opens', () => {
  const key = 'prost:party-boards';
  phone.set(key, JSON.stringify([{ ...toStored({ ...BOARDS[0], id: 'mine', name: 'Ours' }), water: [null, [1, 1]], tunnels: [null] }]));
  expect(customBoards().map((b) => b.name)).toEqual(['Ours']);
  expect(open()).toContain('Classic');
});
