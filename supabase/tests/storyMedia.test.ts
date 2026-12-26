import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { helpers, migration, MIGRATIONS, SETUP } from './pg';

/*
 * supabase/migrations/20270115000000_story_media.sql on top of every migration. `storage` is a stand-in
 * with the two tables and the row level security Supabase has: this shows what our policies allow, not
 * that the real Storage service works.
 */
const STORAGE = `
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, created_at timestamptz default now(), unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
`;

let db: PGlite;
let h: ReturnType<typeof helpers>;
interface Person {
  id: string;
  handle: string;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SETUP);
  await db.exec(STORAGE);
  for (const m of MIGRATIONS) await db.exec(migration(m));
  h = helpers(db);
}, 60_000);
afterAll(() => db.close());

const person = async (name: string): Promise<Person> => {
  const id = await h.user();
  return { id, handle: await h.one<string>(id, `select public.social_join($1, '#336699')`, [name]) };
};
const befriend = async (a: Person, b: Person) => {
  await h.as(a.id, 'select public.friend_add($1)', [b.handle]);
  await h.as(b.id, 'select public.friend_add($1)', [a.handle]);
};
const path = (who: Person, ext = 'jpg') => `${who.id}/${randomUUID()}.${ext}`;
const upload = (who: string, name: string, bucket = 'stories') => h.as(who, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]);
const files = async (who: string, name: string) => (await h.as(who, 'select name from storage.objects where name = $1', [name])).length;
const remove = async (who: string, name: string) => {
  await h.as(who, 'delete from storage.objects where name = $1', [name]);
  return (await h.admin('select 1 from storage.objects where name = $1', [name])).length === 0;
};
const share = (who: string, name: string, texts: unknown = []) => h.one<string>(who, 'select public.story_share($1, $2)', [name, JSON.stringify(texts)]);
const posted = async (who: Person, ext = 'jpg', texts: unknown = []) => {
  const name = path(who, ext);
  await upload(who.id, name);
  return { name, id: await share(who.id, name, texts) };
};
const text = (more: object = {}) => ({ t: 'Prost!', x: 0.5, y: 0.25, s: 1, c: '#ffffff', ...more });

describe('stories with a picture or a video', () => {
  it('friends get the file and the texts on it, strangers neither', async () => {
    const [ann, ben, cat] = [await person('Ann'), await person('Ben'), await person('Cat')];
    await befriend(ann, ben);
    const s = await posted(ann, 'mp4', [text()]);
    expect(await h.as(ben.id, 'select media, texts, mine, seen, body from public.stories_feed()')).toEqual([{ media: s.name, texts: [text()], mine: false, seen: false, body: null }]);
    expect(await files(ben.id, s.name)).toBe(1);
    expect(await h.as(cat.id, 'select media from public.stories_feed()')).toEqual([]);
    expect(await files(cat.id, s.name)).toBe(0);
    // Blocked: no friend any more, and no file either.
    await h.as(ann.id, 'select public.friend_block($1)', [ben.handle]);
    expect(await files(ben.id, s.name)).toBe(0);
  });

  it('nobody but its author can open it once the 24 hours are over', async () => {
    const [ann, ben] = [await person('Ann'), await person('Ben')];
    await befriend(ann, ben);
    const s = await posted(ann);
    await h.admin(`update private.stories set expires_at = now() where id = $1`, [s.id]);
    expect(await files(ben.id, s.name)).toBe(0);
    // Their phone takes the file off.
    expect(await files(ann.id, s.name)).toBe(1);
    expect(await remove(ben.id, s.name)).toBe(false);
    expect(await remove(ann.id, s.name)).toBe(true);
  });

  it('a file goes only into your own folder, as an account, with a sane name, 30 at most', async () => {
    const [ann, ben] = [await person('Ann'), await person('Ben')];
    const guest = await h.user({ guest: true });
    expect(await h.fails(upload(ann.id, path(ann)))).toBeNull();
    expect(await h.fails(upload(ann.id, path(ben)))).toBe('42501');
    expect(await h.fails(upload(guest, `${guest}/${randomUUID()}.jpg`))).toBe('42501');
    for (const bad of [`${ann.id}/x.jpg`, `${ann.id}/${randomUUID()}.svg`, `${ann.id}/a/${randomUUID()}.jpg`, `${ann.id}/${randomUUID()}.jpg.html`]) expect(await h.fails(upload(ann.id, bad))).toBe('42501');
    await h.admin(`insert into storage.buckets (id, name) values ('other', 'other') on conflict do nothing`);
    expect(await h.fails(upload(ann.id, path(ann), 'other'))).toBe('42501');
    expect(await h.fails(h.as(null, `insert into storage.objects (bucket_id, name) values ('stories', $1)`, [path(ann)]))).toBe('42501');
    for (let i = 1; i < 30; i++) await upload(ann.id, path(ann));
    expect(await h.fails(upload(ann.id, path(ann)))).toBe('42501');
  });

  it('only a file that is there, is yours and is not in a story yet; ten live ones', async () => {
    const [ann, ben] = [await person('Ann'), await person('Ben')];
    const guest = await h.user({ guest: true });
    await h.as(guest, `select public.social_join('Gus', '#336699')`);
    expect(await h.fails(share(guest, `${guest}/${randomUUID()}.jpg`))).toBe('P0003');
    expect(await h.fails(share(ann.id, path(ann)))).toBe('22023');
    const his = path(ben);
    await upload(ben.id, his);
    expect(await h.fails(share(ann.id, his))).toBe('22023');
    const s = await posted(ann);
    expect(await h.fails(share(ann.id, s.name))).toBe('23505');
    for (let i = 1; i < 10; i++) await posted(ann);
    expect(await h.fails(posted(ann))).toBe('54000');
  });

  it('checks every text, and keeps nothing else that was sent along', async () => {
    const ann = await person('Ann');
    const s = await posted(ann, 'jpg', [text({ evil: '<script>' })]);
    expect(await h.admin('select texts from private.stories where id = $1', [s.id])).toEqual([{ texts: [text()] }]);
    const name = path(ann);
    await upload(ann.id, name);
    for (const bad of [{ t: '  ' }, { t: 'x'.repeat(201) }, { x: 1.2 }, { y: -0.1 }, { s: 9 }, { s: '1' }, { c: 'red' }, { t: 5 }, { x: null }]) expect(await h.fails(share(ann.id, name, [text(bad)])), JSON.stringify(bad)).toBe('22023');
    for (const bad of [{}, 'x', null, ['x'], Array(11).fill(text())]) expect(await h.fails(share(ann.id, name, bad)), JSON.stringify(bad)).toBe('22023');
    expect(await h.fails(share(ann.id, name, Array(10).fill(text())))).toBeNull();
  });

  it('a reported one keeps its file for the person who looks at it, also after it was deleted', async () => {
    const [ann, ben] = [await person('Ann'), await person('Ben')];
    await befriend(ann, ben);
    const s = await posted(ann, 'jpg', [text(), text({ t: 'Nope' })]);
    await h.as(ben.id, 'select public.story_report($1, $2)', [s.id, 'reported']);
    expect(await h.admin('select body, media from private.story_reports where story = $1', [s.id])).toEqual([{ body: 'Prost! / Nope', media: s.name }]);
    await h.as(ann.id, 'select public.story_delete($1)', [s.id]);
    expect(await remove(ann.id, s.name)).toBe(false);
    expect(await files(ben.id, s.name)).toBe(0);
  });

  it('the bucket is private, with a size limit and only pictures and videos', async () => {
    expect(await h.admin(`select public, file_size_limit::int, allowed_mime_types from storage.buckets where id = 'stories'`)).toEqual([{ public: false, file_size_limit: 52428800, allowed_mime_types: ['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm'] }]);
    expect(await h.fails(h.as(null, `select public.story_file_open('x')`))).toBe('42501');
  });
});
