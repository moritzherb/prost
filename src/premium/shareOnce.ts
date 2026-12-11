/**
 * A share request that can't double up: while one runs for some content, a second tap gets the
 * same request. A finished share isn't remembered: "Delete my data on the server" can remove
 * its code, and a remembered code would then be dead.
 */
export function shareOnce<P>(run: (p: P) => Promise<string>, key: (p: P) => string) {
  const running = new Map<string, Promise<string>>();
  return (p: P): Promise<string> => {
    const k = key(p);
    let r = running.get(k);
    if (!r) {
      r = run(p);
      // A failed share can be tried again.
      const clear = () => running.delete(k);
      r.then(clear, clear);
      running.set(k, r);
    }
    return r;
  };
}
