import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, FakeNode, show } from '../testDom';
import type { StoryFile } from '../lib/storyFile';
import type { StoryRing, StoryText } from '../net/social';

/* The Stories widget (home/Stories.tsx) against a stand-in server: this shows what the phone does with its answers. */
const m = vi.hoisted(() => ({ handle: 'ABCDEFGH' as string | null, rings: [] as unknown[], calls: [] as string[], asked: new Set<string>(), fail: false, bad: '', went: '' }));
vi.mock('../net/cloud', async (real) => ({ ...(await real<object>()), cloudOn: true, keptUser: () => ({ id: 'u', is_anonymous: false }) }));
vi.mock('../lib/router', async (real) => ({ ...(await real<object>()), navigate: (to: string) => void (m.went = to) }));
vi.mock('../lib/storyFile', async (real) => ({
  ...(await real<object>()),
  storyFile: async (f: File): Promise<StoryFile> => {
    if (m.bad) throw new Error(m.bad);
    return { blob: new Blob([f.name]), ext: 'jpg', video: false };
  },
}));
vi.mock('../net/social', async (real) => ({
  ...(await real<object>()),
  joinedHandle: () => m.handle,
  storyFeed: async () => structuredClone(m.rings),
  storyUrl: async (media: string) => (m.asked.add(media), `https://files/${media}`),
  dropOldStories: async (live: string[]) => void m.calls.push(`live ${live.join(' ')}`),
  markStorySeen: (id: string) => void m.calls.push(`seen ${id}`),
  postStory: async (file: StoryFile, texts: StoryText[]) => {
    if (m.fail) throw new Error('no');
    m.calls.push(`post ${await file.blob.text()} ${JSON.stringify(texts)}`);
  },
  deleteStory: async (s: { id: string }) => void m.calls.push(`delete ${s.id}`),
  reportStory: async (id: string) => void m.calls.push(`report ${id}`),
  blockFriend: async (h: string) => void m.calls.push(`block ${h}`),
}));
vi.stubGlobal('Image', class {});
const { useStories } = await import('./Stories');

/** The bar on top that runs while a story shows: what was asked of it, and a hand to end it. */
const bars: { log: string[]; onfinish: (() => void) | null }[] = [];
const still = FakeNode.prototype.animate;
beforeEach(() => {
  localStorage.clear();
  Object.assign(m, { handle: 'ABCDEFGH', rings: [], calls: [], asked: new Set(), fail: false, bad: '', went: '' });
  bars.length = 0;
  FakeNode.prototype.animate = function (this: FakeNode) {
    const bar = { log: [] as string[], onfinish: null as (() => void) | null, finished: Promise.resolve(), play: () => void bar.log.push('play'), pause: () => void bar.log.push('pause'), cancel() {}, finish() {} };
    if (this.closest('.snap-bars')) bars.push(bar);
    return bar;
  };
});
afterEach(() => void (FakeNode.prototype.animate = still));

const text = (t: string): StoryText => ({ t, x: 0.5, y: 0.5, s: 1, c: '#ffffff' });
const story = (id: string, seen = false, more: object = {}) => ({ id, media: `${id}.jpg`, video: false, texts: [text(`Text ${id}`)], at: Date.now(), seen, ...more });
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
const settle = () => act(async () => {});
const open = async () => {
  const ui = await show(<Home />);
  await settle();
  return ui;
};
const all = (sel: string) => (document.body as unknown as FakeNode).querySelectorAll(sel);
const rings = () => all('.story-friend').map((r) => [r.getAttribute('aria-label'), r.className.includes('unseen')]);
const texts = () => all('.snap-text').map((n) => n.textContent);
const props = (n: FakeNode) => Object.entries(n).find(([k]) => k.startsWith('__reactProps'))![1] as Record<string, (e: unknown) => void>;
const type = (value: string) => act(() => props(all('textarea')[0]).onChange({ target: { value } }));
const done = () => fire(all('textarea')[0], 'focusout');
const pick = async (name: string) => {
  const input = all('input').find((i) => i.hasAttribute('accept'))!;
  await act(async () => props(input).onChange({ target: { files: [new File([name], name)], value: '' } }));
};

it('you first, green while there is something new, grey once seen; one after the other, then out', async () => {
  m.rings = [ring('Lea', [story('1', true), story('2')]), ring('Tim', [story('3')])];
  const ui = await open();
  expect(rings()).toEqual([
    ['Add a story', false],
    ['Lea, new story', true],
    ['Tim, new story', true],
  ]);
  // The first new one of each is there before the tap, and the next one while this one shows.
  expect([...m.asked]).toEqual(['2.jpg', '3.jpg']);
  ui.tap('Lea, new story');
  await settle();
  expect([...m.asked]).toEqual(['2.jpg', '3.jpg']);
  // The first one not seen yet, its picture and the text on it.
  expect(all('.snap-media')[0].getAttribute('src')).toBe('https://files/2.jpg');
  expect(texts()).toEqual(['Text 2']);
  expect(m.calls).toEqual(['live ', 'seen 2']);
  expect(rings()[1]).toEqual(['Lea, story seen', false]);
  ui.tap('Next');
  await settle();
  expect(texts()).toEqual(['Text 3']);
  ui.tap('Back');
  await settle();
  expect(texts()).toEqual(['Text 2']);
  ui.tap('Next');
  ui.tap('Next');
  await settle();
  expect(texts()).toEqual([]);
  await ui.close();
});

it('goes on by itself once the picture is there, and waits while a finger holds it or a question is open', async () => {
  m.rings = [ring('Lea', [story('1'), story('2'), story('3')])];
  const ui = await open();
  ui.tap('Lea, new story');
  await settle();
  expect([...m.asked]).toEqual(['1.jpg', '2.jpg']);
  // Not loaded yet: it doesn't run.
  expect(bars[0].log.at(-1)).toBe('pause');
  fire(all('.snap-media')[0], 'load');
  expect(bars[0].log.at(-1)).toBe('play');
  const zones = all('.snap-zones')[0];
  fire(zones, 'pointerdown', { clientX: 200, clientY: 300 });
  expect(bars[0].log.at(-1)).toBe('pause');
  fire(zones, 'pointerup', { clientX: 200, clientY: 300 });
  expect(bars[0].log.at(-1)).toBe('play');
  ui.tap('Report');
  expect(bars[0].log.at(-1)).toBe('pause');
  ui.tap('Cancel');
  expect(bars[0].log.at(-1)).toBe('play');
  act(() => bars[0].onfinish!());
  await settle();
  expect(texts()).toEqual(['Text 2']);
  await ui.close();
});

it('a new list from the server, back in the app, does not put someone else under the eyes', async () => {
  m.rings = [ring('Lea', [story('1')]), ring('Tim', [story('3')])];
  const ui = await open();
  ui.tap('Lea, new story');
  await settle();
  m.rings = [ring('Tim', [story('3')]), ring('Lea', [story('1', true)])];
  fire(document as unknown as FakeNode, 'visibilitychange');
  await settle();
  expect(texts()).toEqual(['Text 1']);
  ui.tap('Close');
  await settle();
  fire(document as unknown as FakeNode, 'visibilitychange');
  await settle();
  expect(rings().map((r) => r[0])).toEqual(['Add a story', 'Tim, new story', 'Lea, story seen']);
  await ui.close();
});

it('a picture of your own with texts on it: written, changed, taken off, sent once', async () => {
  const ui = await open();
  await pick('pub.jpg');
  ui.tap('Add text');
  expect(all('textarea')[0].closest('[data-still]')).toBeTruthy();
  type('  Prost  ');
  done();
  expect(texts()).toEqual(['Prost']);
  ui.tap('Add text');
  type('Oops');
  done();
  expect(texts()).toEqual(['Prost', 'Oops']);
  // Emptied, it is gone.
  ui.tap('Oops');
  type(' ');
  done();
  ui.tap('Prost');
  ui.tap('Colour 3');
  type('Prost!');
  done();
  expect(texts()).toEqual(['Prost!']);
  // Not sent: said there, and everything stays.
  m.fail = true;
  ui.tap('Post story');
  await settle();
  expect(document.body.textContent).toContain('That didn’t work.');
  expect(texts()).toEqual(['Prost!']);
  m.fail = false;
  m.rings = [ring('Me', [story('9', true)], true)];
  ui.tap('Post story');
  await settle();
  const sent = m.calls.filter((c) => c.startsWith('post'));
  expect(sent.length).toBe(1);
  expect(sent[0]).toMatch(/^post pub\.jpg \[\{"t":"Prost!","x":0\.5,"y":0\.5,"s":1,"c":"#[0-9a-f]{6}"\}\]$/);
  expect(sent[0]).not.toContain('#ffffff');
  expect(rings()[0]).toEqual(['Your story', false]);
  expect(all('.snap').length).toBe(0);
  await ui.close();
});

it('a text goes where the finger puts it, never off the picture, and into the bin', async () => {
  const ui = await open();
  await pick('a.jpg');
  ui.tap('Add text');
  type('Hi');
  done();
  const drag = (x: number, y: number) => {
    fire(all('.snap-text')[0], 'pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    for (const [px, py] of [[105, 110], [x, y]]) fire(all('.snap-text')[0], 'pointermove', { pointerId: 1, clientX: px, clientY: py });
  };
  // The stand-in screen's boxes are all 340 by 440, at the corner; the bin is a small one at the bottom.
  const box = FakeNode.prototype.getBoundingClientRect;
  FakeNode.prototype.getBoundingClientRect = function (this: FakeNode) {
    return this.className.includes('snap-bin') ? { left: 140, top: 500, right: 200, bottom: 560, width: 60, height: 60, x: 140, y: 500 } : box.call(this);
  };
  drag(134, 188);
  fire(all('.snap-text')[0], 'pointerup', { pointerId: 1, clientX: 134, clientY: 188 });
  expect([all('.snap-text')[0].style.left, all('.snap-text')[0].style.top]).toEqual(['60%', '70%']);
  drag(1000, -900);
  fire(all('.snap-text')[0], 'pointerup', { pointerId: 1, clientX: 1000, clientY: -900 });
  expect([all('.snap-text')[0].style.left, all('.snap-text')[0].style.top]).toEqual(['100%', '0%']);
  // A tap, and at once a finger again: it still has hold of the text a moment later.
  const at = { pointerId: 1, clientX: 100, clientY: 100 };
  fire(all('.snap-text')[0], 'pointerdown', at);
  fire(all('.snap-text')[0], 'pointerup', at);
  fire(all('.snap-text')[0], 'pointerdown', at);
  await act(() => new Promise((r) => setTimeout(r, 5)));
  fire(all('.snap-text')[0], 'pointermove', { pointerId: 1, clientX: 66, clientY: 144 });
  fire(all('.snap-text')[0], 'pointerup', { pointerId: 1, clientX: 66, clientY: 144 });
  expect([all('.snap-text')[0].style.left, all('.snap-text')[0].style.top]).toEqual(['90%', '10%']);
  // Thrown in: the finger is up again before the screen was drawn anew.
  act(() => {
    drag(170, 530);
    fire(all('.snap-text')[0], 'pointerup', { pointerId: 1, clientX: 170, clientY: 530 });
  });
  expect(texts()).toEqual([]);
  FakeNode.prototype.getBoundingClientRect = box;
  await ui.close();
});

it('says what is wrong with a video that is too long, and lets you choose another', async () => {
  const ui = await open();
  m.bad = 'too-long';
  await pick('film.mov');
  expect(document.body.textContent).toContain('30 seconds');
  expect(ui.has('Post story')).toBe(false);
  m.bad = 'unreadable video';
  await pick('film.mov');
  expect(document.body.textContent).toContain('That didn’t work. Try another picture or video.');
  m.bad = '';
  await pick('ok.jpg');
  expect(ui.has('Post story')).toBe(true);
  // Something on it: asked before it is thrown away.
  ui.tap('Close');
  await settle();
  expect(all('.snap').length).toBe(0);
  await pick('ok.jpg');
  ui.tap('Add text');
  type('Hi');
  done();
  ui.tap('Close');
  await settle();
  expect(all('.snap').length).toBe(1);
  ui.tap('Throw away');
  await settle();
  expect(all('.snap').length).toBe(0);
  await ui.close();
});

it('can be reported, then its author blocked; your own deleted, each after a question', async () => {
  m.rings = [ring('Me', [story('9', true)], true), ring('Lea', [story('1')])];
  const ui = await open();
  m.calls = [];
  ui.tap('Lea, new story');
  ui.tap('Report');
  expect(m.calls).toEqual(['seen 1']);
  ui.tap('Report story');
  await settle();
  expect(m.calls).toEqual(['seen 1', 'report 1']);
  ui.tap('Block Lea');
  await settle();
  expect(m.calls).toContain('block Lea');
  ui.tap('Your story');
  ui.tap('Delete');
  ui.tap('Delete story');
  await settle();
  expect(m.calls).toContain('delete 9');
  await ui.close();
});

it('without a friend code it leads to Friends', async () => {
  m.handle = null;
  const ui = await open();
  ui.tap('Add a story');
  expect(m.went).toContain('friends');
  await ui.close();
});
