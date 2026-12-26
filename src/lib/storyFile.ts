import { loadImage, releaseImage } from './photo';

/** A picture or video for a story, ready to send. */
export interface StoryFile {
  blob: Blob;
  ext: 'jpg' | 'mp4' | 'mov' | 'webm';
  video: boolean;
}

/** The longest side and the short one a picture is sent with: a phone's whole screen, a few hundred kB. */
const LONG = 1920;
const SHORT = 1080;
/** The longest video (s) and the biggest one: the server's limit, about 20 seconds as an iPhone films them. */
export const VIDEO_MAX_S = 30;
export const VIDEO_MAX_MB = 50;
const VIDEOS: Record<string, StoryFile['ext']> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };

/** What the phone's picker gave, as it is sent. 'too-long': over one of the video limits; any other error: it can't be read. */
export async function storyFile(file: File): Promise<StoryFile> {
  if (!file.type.startsWith('video/')) return picture(file);
  const ext = VIDEOS[file.type];
  if (!ext) throw new Error('unknown video');
  if (file.size > VIDEO_MAX_MB * 1024 * 1024 || (await seconds(file)) > VIDEO_MAX_S + 0.5) throw new Error('too-long');
  return { blob: ext === 'webm' ? file : new Blob([await withoutPlace(file)], { type: file.type }), ext, video: true };
}

/** Drawn anew: smaller, and without what the camera wrote into the file (where and when it was taken). */
async function picture(file: File): Promise<StoryFile> {
  const img = await loadImage(file);
  try {
    const { naturalWidth: w, naturalHeight: h } = img;
    const by = Math.min(1, LONG / Math.max(w, h), SHORT / Math.min(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * by);
    canvas.height = Math.round(h * by);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.imageSmoothingQuality = 'high';
    // Behind a transparent picture; as JPEG it would turn black.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    if (!blob) throw new Error('no picture');
    return { blob, ext: 'jpg', video: false };
  } finally {
    releaseImage(img);
  }
}

/** How long a video is; refused when the phone can't play it. */
function seconds(file: File) {
  return new Promise<number>((done, fail) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const end = () => {
      URL.revokeObjectURL(url);
      v.removeAttribute('src');
    };
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    v.onloadedmetadata = () => (done(v.duration), end());
    v.onerror = () => (fail(new Error('unreadable video')), end());
    v.src = url;
  });
}

/** Boxes that hold others, and those with remarks about the film: where it was made, by which phone. */
const INSIDE = ['moov', 'trak'];
const REMARKS = ['udta', 'meta', 'uuid'];

/** The box that starts at `at`: its type, its content's start and its end. */
function boxAt(v: DataView, at: number, end: number) {
  const type = String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + at + 4, 4));
  let size = v.getUint32(at);
  let head = 8;
  if (size === 1) {
    size = Number(v.getBigUint64(at + 8));
    head = 16;
  } else if (size === 0) size = end - at;
  if (size < head) throw new Error('broken video');
  return { type, from: at + head, to: at + size };
}

/**
 * An MP4 or MOV without the place it was filmed at (phones write it down there): the boxes with remarks
 * become empty filler of the same length, so everything else stays where the file says it is.
 */
export async function withoutPlace(file: Blob): Promise<Blob> {
  const parts: BlobPart[] = [];
  let film = false;
  for (let at = 0; at < file.size; ) {
    const head = await file.slice(at, at + 16).arrayBuffer();
    if (head.byteLength < 8) throw new Error('broken video');
    const { type, from, to } = boxAt(new DataView(head.byteLength < 16 ? new Uint8Array([...new Uint8Array(head), ...new Uint8Array(8)]).buffer : head), 0, file.size - at);
    if (at + to > file.size) throw new Error('broken video');
    if (INSIDE.includes(type)) {
      film = true;
      const bytes = new Uint8Array(await file.slice(at, at + to).arrayBuffer());
      clean(bytes, from, to);
      parts.push(bytes);
    } else if (REMARKS.includes(type)) parts.push(filler(to));
    else parts.push(file.slice(at, at + to));
    at += to;
  }
  if (!film) throw new Error('no video');
  return new Blob(parts, { type: file.type });
}

function clean(bytes: Uint8Array, start: number, end: number) {
  const v = new DataView(bytes.buffer);
  // (Up to 7 zeros may end a list of boxes in a MOV.)
  for (let at = start; at + 8 <= end; ) {
    const { type, from, to } = boxAt(v, at, end);
    if (to > end) throw new Error('broken video');
    if (INSIDE.includes(type)) clean(bytes, from, to);
    else if (REMARKS.includes(type)) bytes.set(filler(to - at), at);
    at = to;
  }
}

/** An empty box this long ("free": players skip it). */
function filler(size: number) {
  const box = new Uint8Array(size);
  new DataView(box.buffer).setUint32(0, size);
  box.set([0x66, 0x72, 0x65, 0x65], 4);
  return box;
}
