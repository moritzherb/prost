export function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomInt(min: number, max: number) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * A whole number from 0 to n − 1, each equally likely: from the browser's crypto source, with
 * rejection so no value is favoured (Math.random where crypto is missing, e.g. very old browsers).
 */
export function fairIndex(n: number): number {
  if (n <= 1) return 0;
  const c = globalThis.crypto;
  if (!c?.getRandomValues) return Math.floor(Math.random() * n);
  const limit = Math.floor(0x100000000 / n) * n;
  const box = new Uint32Array(1);
  do c.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % n;
}

/** One of them and the rest: a card drawn from anywhere in the deck, each still in it equally likely. */
export function draw<T>(items: readonly T[]): [T, T[]] {
  const at = fairIndex(items.length);
  return [items[at], items.filter((_, i) => i !== at)];
}
