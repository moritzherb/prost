import { beforeEach, expect, it, vi } from 'vitest';

/* A story's file on its way to the server and off it again, against a stand-in for Supabase Storage. */
const m = vi.hoisted(() => ({ log: [] as string[], files: [] as { name: string; created_at: string }[], upload: null as object | null, share: null as object | null, signed: 0 }));
vi.mock('./cloud', async (real) => ({
  ...(await real<object>()),
  cloudOn: true,
  keptUser: () => ({ id: 'me', is_anonymous: false }),
  signedIn: async () => ({
    rpc: async (fn: string, args: { p_media?: string; p_id?: string; p_texts?: unknown[] }) => {
      m.log.push(`${fn} ${args.p_media ?? args.p_id}${args.p_texts ? ` ${args.p_texts.length}` : ''}`);
      return { data: 'id', error: fn === 'story_share' ? m.share : null };
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _file: Blob, o: { contentType: string }) => (m.log.push(`upload ${bucket} ${path} ${o.contentType}`), { error: m.upload }),
        remove: async (paths: string[]) => (m.log.push(`remove ${paths.join(' ')}`), { error: null }),
        list: async (folder: string) => ({ data: folder === 'me' ? m.files : [], error: null }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `${path}?${++m.signed}` }, error: null }),
      }),
    },
  }),
}));
const { deleteStory, dropOldStories, postStory, storyUrl } = await import('./social');
const file = { blob: new Blob(['x'], { type: 'video/mp4' }), ext: 'mp4' as const, video: true };
const texts = [{ t: 'Prost!', x: 0.5, y: 0.5, s: 1, c: '#ffffff' }];

beforeEach(() => Object.assign(m, { log: [], files: [], upload: null, share: null }));

it('puts the file into your own folder first, then shares it with its texts', async () => {
  await postStory(file, texts);
  const path = m.log[0].split(' ')[2];
  expect(path).toMatch(/^me\/[0-9a-f-]{36}\.mp4$/);
  expect(m.log).toEqual([`upload stories ${path} video/mp4`, `story_share ${path} 1`]);
});

it('shares nothing when the file did not get there, and takes the file off when it could not be shared', async () => {
  m.upload = { message: 'Failed to fetch' };
  await expect(postStory(file, texts)).rejects.toMatchObject({ kind: 'offline' });
  expect(m.log.length).toBe(1);
  Object.assign(m, { log: [], upload: null, share: { code: '54000' } });
  await expect(postStory(file, texts)).rejects.toMatchObject({ kind: 'too-big' });
  expect(m.log[2]).toBe(`remove ${m.log[0].split(' ')[2]}`);
});

it('takes your files off once their story is over, but not one another phone is just sending', async () => {
  const old = new Date(Date.now() - 26 * 3600_000).toISOString();
  m.files = [
    { name: 'live.jpg', created_at: old },
    { name: 'over.jpg', created_at: old },
    { name: 'sending.mp4', created_at: new Date().toISOString() },
  ];
  await dropOldStories(['me/live.jpg']);
  expect(m.log).toEqual(['remove me/over.jpg']);
  m.log = [];
  m.files = [m.files[0]];
  await dropOldStories(['me/live.jpg']);
  expect(m.log).toEqual([]);
});

it('deletes the story, then its file; asks for an address once, and again before it runs out', async () => {
  await deleteStory({ id: '7', media: 'me/7.jpg' });
  expect(m.log).toEqual(['story_delete 7', 'remove me/7.jpg']);
  vi.useFakeTimers();
  const first = await storyUrl('a/1.jpg');
  expect(await storyUrl('a/1.jpg')).toBe(first);
  vi.advanceTimersByTime(3600_000);
  expect(await storyUrl('a/1.jpg')).not.toBe(first);
  vi.useRealTimers();
});
