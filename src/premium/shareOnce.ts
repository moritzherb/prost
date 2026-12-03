/**
 * A share request that can't double up: while one runs for some content, a second tap gets the
 * same request; content already shared in this session gets the same code again (the server makes
 * a new code on every call).
 */
export function shareOnce<P>(run: (p: P) => Promise<string>, key: (p: P) => string) {
  const done = new Map<string, string>();
  const running = new Map<string, Promise<string>>();
  return (p: P): Promise<string> => {
    const k = key(p);
    const known = done.get(k);
    if (known) return Promise.resolve(known);
    let r = running.get(k);
    if (!r) {
      r = run(p).then((code) => {
        done.set(k, code);
        return code;
      });
      // A failed share can be tried again.
      const clear = () => running.delete(k);
      r.then(clear, clear);
      running.set(k, r);
    }
    return r;
  };
}
