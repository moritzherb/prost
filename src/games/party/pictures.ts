import { appFont, fontsLoaded, fontsReady } from '../../lib/fonts';
import { drawGlyph } from '../../lib/glyphs';
import { ACE, paintAce } from './ace';
import type { Board } from './boards';
import { drawDie } from './die3d';
import { FIELDS, param, type FieldPic } from './fields';
import { shade } from './pawns';
import { paintIcon3d } from './token';

/** Field pictures are drawn once at this size (CSS px) and then laid onto the board. */
export const TEX = 200;
/** Below each field's picture, its front side (the field's thickness, as seen from the camera). */
export const EDGE = 18;
export const INK = '#1d1b16';

/** Twice the pixels at most: sharp enough, and half the drawing of three times on the newest phones. */
export const boardRatio = () => Math.min(window.devicePixelRatio || 1, 2);

/** Each field's name as it reads on the board, in the current language. */
export const labelsOf = (board: Board) => board.fields.map((f) => FIELDS[f.kind].label(param(f)));

/** A rounded rectangle as a path. */
export function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Text in lines that fit `width`, as big as it can be between `max` and `min` px. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number, max: number, min: number, font: (px: number) => string) {
  const words = text.split(/\s+/);
  for (let px = max; px >= min; px -= 2) {
    ctx.font = font(px);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width <= width || !line) line = next;
      else {
        lines.push(line);
        line = w;
      }
    }
    lines.push(line);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= width)) return { lines, px };
  }
  ctx.font = font(min);
  return { lines: [text], px: min };
}

/** A board's pictures (each field's top, and what stands on it), each drawn once: the first time it is asked for. */
export class Pictures {
  private fields: HTMLCanvasElement[] = [];
  private icons = new Map<string, HTMLCanvasElement>();

  constructor(
    private board: Board,
    private labels: string[],
    private ratio: number,
  ) {}

  field(i: number): HTMLCanvasElement {
    let c = this.fields[i];
    if (c) return c;
    c = document.createElement('canvas');
    c.width = Math.round(TEX * this.ratio);
    c.height = Math.round((TEX + EDGE) * this.ratio);
    const ctx = c.getContext('2d')!;
    ctx.scale(this.ratio, this.ratio);
    this.drawField(ctx, i);
    return (this.fields[i] = c);
  }

  private drawField(ctx: CanvasRenderingContext2D, i: number) {
    const f = this.board.fields[i];
    const info = FIELDS[f.kind];
    const label = this.labels[i] ?? '';
    const m = 6;
    const size = TEX - m * 2;
    // The front side first, peeking out below the top.
    rounded(ctx, m, m + EDGE, size, size, 26);
    ctx.fillStyle = shade(info.color, -0.5);
    ctx.fill();
    ctx.save();
    rounded(ctx, m, m, size, size, 26);
    ctx.fillStyle = info.color;
    ctx.fill();
    ctx.clip();
    if (f.kind === 'goal') {
      // Chequered flag.
      const sq = size / 8;
      ctx.fillStyle = '#fff';
      ctx.fillRect(m, m, size, size);
      ctx.fillStyle = INK;
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) if ((a + b) % 2) ctx.fillRect(m + a * sq, m + b * sq, sq, sq);
      ctx.fillStyle = info.color;
      rounded(ctx, m + 26, m + 30, size - 52, size - 60, 22);
      ctx.fill();
    } else if (f.kind === 'bridge') {
      // Planks across the way over, rails along it.
      // Planks across the way over: the way runs up the board when the fields before and after lie above or below.
      const here = this.board.spots[i];
      const near = [this.board.spots[i - 1], this.board.spots[i + 1]].filter(Boolean);
      const across = !!here && near.some((n) => n.x === here.x);
      ctx.strokeStyle = shade(info.color, -0.35);
      ctx.lineWidth = 3;
      for (let k = m + 16; k < TEX; k += 22) {
        ctx.beginPath();
        if (across) {
          ctx.moveTo(m, k);
          ctx.lineTo(TEX - m, k);
        } else {
          ctx.moveTo(k, m);
          ctx.lineTo(k, TEX - m);
        }
        ctx.stroke();
      }
      ctx.fillStyle = shade(info.color, -0.45);
      if (across) {
        ctx.fillRect(m, m, 14, size);
        ctx.fillRect(TEX - m - 14, m, 14, size);
      } else {
        ctx.fillRect(m, m, size, 14);
        ctx.fillRect(m, TEX - m - 14, size, 14);
      }
    } else {
      // A little shine from the top left.
      const g = ctx.createLinearGradient(0, 0, TEX, TEX);
      g.addColorStop(0, 'rgba(255,255,255,0.35)');
      g.addColorStop(0.5, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, TEX, TEX);
    }
    if (f.kind === 'mole') {
      // The mole's hole, dug into the field.
      ctx.fillStyle = '#3b2616';
      ctx.beginPath();
      ctx.ellipse(TEX / 2, TEX * 0.36, 48, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c120a';
      ctx.beginPath();
      ctx.ellipse(TEX / 2, TEX * 0.38, 34, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    rounded(ctx, m, m, size, size, 26);
    ctx.lineWidth = 7;
    ctx.strokeStyle = INK;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    if (f.kind === 'start' || f.kind === 'goal') {
      if (info.icon !== ACE) drawGlyph(ctx, info.icon, TEX / 2 - 34, TEX / 2 - 52, 68, INK, 2.2);
      const { lines } = fit(ctx, label.toUpperCase(), size - 30, 44, 24, (p) => `900 ${p}px ${appFont('display')}`);
      ctx.fillText(lines[0], TEX / 2, TEX / 2 + 50);
      return;
    }
    // The number in the corner; the name big across the front (the picture stands at the back).
    ctx.font = `700 22px ${appFont('body')}`;
    ctx.fillStyle = 'rgba(29,27,22,0.55)';
    ctx.textAlign = 'right';
    ctx.fillText(String(i), TEX - m - 14, m + 22);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    const { lines, px } = fit(ctx, label.toUpperCase(), size - 22, 44, 24, (p) => `900 ${p}px ${appFont('display')}`);
    const lh = px * 0.92;
    const y0 = TEX * 0.74 - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, k) => ctx.fillText(l, TEX / 2, y0 + k * lh));
  }

  /** A field's picture standing at the back of it: the Ace's card, or the picture as a solid thing in the field's colour (token.ts). */
  icon(icon: FieldPic, color: string): HTMLCanvasElement {
    const key = `${icon} ${color}`;
    let c = this.icons.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    const px = 96;
    const r = this.ratio;
    c.width = c.height = Math.round(px * 1.25 * r);
    const ctx = c.getContext('2d')!;
    ctx.scale(r, r);
    if (icon === ACE) paintAce(ctx, (px * 1.25) / 2, px * 1.25 - px * 0.16, px * 0.9);
    else paintIcon3d(ctx, icon, (px * 1.25) / 2, px * 1.25 - px * 0.16, px * 0.84, color);
    this.icons.set(key, c);
    return c;
  }
}

/** The pictures of the board being set up or played: one board's at a time, they take some 40 MB. */
let kept: { board: Board; key: string; pics: Pictures } | null = null;

/** This board's pictures: the ones already made, if they'd look the same. */
export function picturesOf(board: Board, labels: string[], ratio: number): Pictures {
  const key = [ratio, appFont('display'), appFont('body'), fontsLoaded(), ...labels].join('\n');
  if (kept?.board !== board || kept.key !== key) kept = { board, key, pics: new Pictures(board, labels, ratio) };
  return kept.pics;
}

/** The setup slides in first. */
const SETTLE_MS = 350;

/**
 * Draws a board's pictures while its setup is open: all of them at the first tap held the game up for
 * about half a second. One a frame, and none while the setup is being scrolled, so nothing stutters
 * there either. Returns the way to stop and let them go.
 */
export function prepare(board: Board): () => void {
  let stopped = false;
  let scrolled = -Infinity;
  const onScroll = () => void (scrolled = performance.now());
  document.addEventListener('scroll', onScroll, true);
  void fontsReady().then(() => {
    if (stopped) return;
    const pics = picturesOf(board, labelsOf(board), boardRatio());
    const kinds = new Set(board.fields.map((f) => f.kind));
    // Nothing stands on these.
    for (const bare of ['start', 'goal', 'mole', 'bridge'] as const) kinds.delete(bare);
    const todo = [
      ...board.fields.map((_, i) => () => pics.field(i)),
      ...[...kinds].map((kind) => () => pics.icon(FIELDS[kind].icon, FIELDS[kind].color)),
      // A die nobody sees: the very first one takes far longer than all that follow, and stopped the first throw.
      () => {
        const c = document.createElement('canvas');
        c.width = c.height = 240;
        drawDie(c.getContext('2d')!, 240, 30, 30, 0, undefined, false);
        return c;
      },
    ];
    // Browsers put off drawing a canvas until it is used: laid onto this one, it is drawn now.
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = 1;
    const ctx = sheet.getContext('2d')!;
    const step = () => {
      if (stopped || !todo.length) return;
      if (performance.now() - scrolled > 150) ctx.drawImage(todo.shift()!(), 0, 0, 1, 1);
      requestAnimationFrame(step);
    };
    window.setTimeout(step, SETTLE_MS);
  });
  return () => {
    stopped = true;
    document.removeEventListener('scroll', onScroll, true);
    kept = null;
  };
}
