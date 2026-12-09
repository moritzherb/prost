import { useEffect, useRef, useState } from 'react';
import { isNative, toNative } from './native';

/** What happened: the share sheet opened, the text went to the clipboard, the person backed out, or nothing worked. */
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Sends something on: the app's share sheet, the browser's, or, where neither exists (most desktop
 * browsers), the clipboard. `copy` is what the clipboard gets (the code alone, say); default the link
 * or the text.
 */
export async function shareOrCopy({ title = 'prost!', text, url = '', copy }: { title?: string; text: string; url?: string; copy?: string }): Promise<ShareResult> {
  if (isNative) {
    toNative({ type: 'share', title, text, url });
    return 'shared';
  }
  if (navigator.share) {
    try {
      await navigator.share(url ? { title, text, url } : { title, text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Refused for another reason (no permission, a desktop without share targets): copy instead.
    }
  }
  try {
    await navigator.clipboard.writeText(copy ?? (url || text));
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** The last copy's outcome for two seconds, so a button can say "Copied" or "Couldn’t copy". */
export function useShareNote() {
  const [note, setNote] = useState<'copied' | 'failed' | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const run = async (args: Parameters<typeof shareOrCopy>[0]) => {
    const r = await shareOrCopy(args);
    if (r !== 'copied' && r !== 'failed') return r;
    setNote(r);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(null), 2000);
    return r;
  };
  return [note, run] as const;
}
