import { expect, it } from 'vitest';
import { withoutPlace } from './storyFile';

/* The boxes a phone's camera writes, as small as they get: [size][type][content]. */
const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const box = (type: string, ...content: Uint8Array[]) => {
  const body = join(...content);
  const head = new Uint8Array(8);
  new DataView(head.buffer).setUint32(0, body.length + 8);
  head.set(bytes(type), 4);
  return join(head, body);
};
/** The same with its size in 64 bits, as long recordings have it. */
const big = (type: string, body: Uint8Array) => {
  const head = new Uint8Array(16);
  const v = new DataView(head.buffer);
  v.setUint32(0, 1);
  head.set(bytes(type), 4);
  v.setUint32(12, body.length + 16);
  return join(head, body);
};
const PLACE = '+52.5200+013.4050/';
const moov = () => box('moov', box('mvhd', bytes('clock')), box('udta', box('©xyz', bytes(PLACE))), box('meta', bytes(`com.apple.quicktime.location.ISO6709${PLACE}`)), box('trak', box('tkhd', bytes('track')), box('udta', bytes(PLACE)), box('meta', bytes(PLACE)), box('mdia', bytes('samples'))));
const read = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const text = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

it('takes the place out of a video, wherever the phone wrote it, and nothing else', async () => {
  const film = bytes('the film itself');
  for (const file of [join(box('ftyp', bytes('qt')), box('mdat', film), moov()), join(box('ftyp', bytes('mp42')), moov(), big('mdat', film)), join(moov(), box('uuid', bytes(PLACE)), box('mdat', film))]) {
    const out = await read(await withoutPlace(new Blob([file])));
    expect(text(out)).not.toContain('+52');
    expect(text(out)).not.toContain('ISO6709');
    for (const kept of ['clock', 'track', 'samples', 'the film itself']) expect(text(out)).toContain(kept);
    // As long as before, so every place in the file that points at the film still does.
    expect(out.length).toBe(file.length);
  }
});

it('refuses what is no video, or a broken one', async () => {
  for (const bad of [bytes('hello, I am a text file'), new Uint8Array(0), box('ftyp', bytes('mp42')), join(box('ftyp', bytes('mp42')), moov()).slice(0, 60)]) await expect(withoutPlace(new Blob([bad]))).rejects.toThrow();
});
