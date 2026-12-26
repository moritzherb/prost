import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { type FakeNode, show } from '../testDom';
import type { StoryRing } from '../net/social';

/* The Stories widget (home/Stories.tsx) against a stand-in server: this shows what the phone does with its answers. */
const m = vi.hoisted(() => ({ handle: 'ABCDEFGH' as string | null, rings: [] as unknown[], calls: [] as string[], fail: false, went: '' }));
vi.mock('../net/cloud', async (real) => ({ ...(await real<object>()), cloudOn: true, keptUser: () => ({ id: 'u', is_anonymous: false }) }));
vi.mock('../lib/router', async (real) => ({ ...(await real<object>()), navigate: (to: string) => void (m.went = to) }));
vi.mock('../net/social', async (real) => ({
  ...(await real<object>()),
  joinedHandle: () => m.handle,
  storyFeed: async () => structuredClone(m.rings),
  markStorySeen: (id: string) => void m.calls.push(`seen ${id}`),
  postStory: async (body: string, game: string | null) => {
    if (m.fail) throw new Error('no');
    m.calls.push(`post ${body} ${game}`);
  },
  deleteStory: async (id: string) => void m.calls.push(`delete ${id}`),
  reportStory: async (id: string) => void m.calls.push(`report ${id}`),
  blockFriend: async (h: string) => void m.calls.push(`block ${h}`),
}));
const { useStories } = await import('./Stories');

const story = (id: string, seen = false) => ({ id, body: `Text ${id}`, game: null, at: Date.now(), seen });
const ring = (name: string, stories: ReturnType<typeof story>[], mine = false): StoryRing => ({ handle: name, name, color: '#112233', mine, stories, unseen: stories.some((s) => !s.seen) });

function Home() {
  const s = useStories(true);
  return (
    <>
      {s.widget}
      {s.windows}
    </>
  );
}
const open = async () => {
  const ui = await show(<Home />);
  await act(async () => {});
  return ui;
};
const rings = (ui: { box: FakeNode }) => ui.box.querySelectorAll('.story-friend').map((r) => [r.getAttribute('aria-label'), r.className.includes('unseen')]);
const body = () => (document.body.querySelector('.story-words') as unknown as FakeNode | null)?.textContent;
const settle = () => act(async () => {});

beforeEach(() => {
  localStorage.clear();
  Object.assign(m, { handle: 'ABCDEFGH', rings: [], calls: [], fail: false, went: '' });
});

it('you first, green while there is something new, grey once seen; one after the other', async () => {
  m.rings = [ring('Lea', [story('1', true), story('2')]), ring('Tim', [story('3')])];
  const ui = await open();
  expect(rings(ui)).toEqual([
    ['Add a story', false],
    ['Lea, new story', true],
    ['Tim, new story', true],
  ]);
  ui.tap('Lea, new story');
  // The first one not seen yet.
  expect(body()).toBe('Text 2');
  expect(m.calls).toEqual(['seen 2']);
  expect(rings(ui)[1]).toEqual(['Lea, story seen', false]);
  ui.tap('Next');
  expect(body()).toBe('Text 3');
  expect(rings(ui)[2]).toEqual(['Tim, story seen', false]);
  await ui.close();
});

it('a story of your own: written, sent once, and there afterwards', async () => {
  const ui = await open();
  ui.tap('Add a story');
  const field = document.body.querySelector('textarea') as unknown as FakeNode;
  expect(field.closest('[data-still]')).toBeTruthy();
  const change = Object.entries(field).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
  const type = (value: string) => act(() => change.onChange({ target: { value } }));
  type('  ');
  ui.tap('Post story');
  expect(m.calls).toEqual([]);
  // Not sent: said there, and the text stays.
  m.fail = true;
  type('Pub at nine');
  ui.tap('Post story');
  await settle();
  expect(document.body.textContent).toContain('That didn’t work.');
  m.fail = false;
  m.rings = [ring('Me', [story('9', true)], true)];
  ui.tap('Post story');
  await settle();
  expect(m.calls).toEqual(['post Pub at nine null']);
  expect(rings(ui)[0]).toEqual(['Your story', false]);
  await ui.close();
});

it('about a game: the chosen one looks chosen, and goes along', async () => {
  localStorage.setItem('prost:recent-games', JSON.stringify(['kings-cup', 'war']));
  const ui = await open();
  ui.tap('Add a story');
  const field = document.body.querySelector('textarea') as unknown as FakeNode;
  const change = Object.entries(field).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
  act(() => change.onChange({ target: { value: 'Pub' } }));
  ui.tap('Kings Cup');
  // `active` is the class the styles know.
  expect((document.body as unknown as FakeNode).querySelectorAll('.chip.active').map((c) => c.textContent)).toEqual(['Kings Cup']);
  ui.tap('Post story');
  await settle();
  expect(m.calls).toEqual(['post Pub kings-cup']);
  await ui.close();
});

it('can be reported, then its author blocked; your own deleted, each after a question', async () => {
  m.rings = [ring('Me', [story('9', true)], true), ring('Lea', [story('1')])];
  const ui = await open();
  ui.tap('Lea, new story');
  ui.tap('Report');
  expect(m.calls).toEqual(['seen 1']);
  ui.tap('Report story');
  await settle();
  expect(m.calls).toEqual(['seen 1', 'report 1']);
  ui.tap('Block Lea');
  await settle();
  expect(m.calls).toEqual(['seen 1', 'report 1', 'block Lea']);
  ui.tap('Your story');
  ui.tap('Delete');
  ui.tap('Delete story');
  await settle();
  expect(m.calls.at(-1)).toBe('delete 9');
  await ui.close();
});

it('without a friend code it leads to Friends', async () => {
  m.handle = null;
  const ui = await open();
  ui.tap('Add a story');
  expect(m.went).toContain('friends');
  await ui.close();
});
