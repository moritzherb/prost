import type { FromNative, ToNative } from '../lib/native';

/*
 * Getting purchases to the server. The store app buys under this phone's backend user id
 * (`identity`, then RevenueCat logIn). A purchase made before that (offline, or tapped quickly)
 * sits under an anonymous RevenueCat id that the webhook can't place; logIn moves it to the user,
 * and then the server is asked to re-read RevenueCat for this user (Edge Function
 * sync-entitlements). That happens once a session for anyone who owns something, and after every
 * purchase or restore. The paywall also sends `identity` when it opens; that logIn alone asks the
 * server nothing (each sync is rate limited and costs a RevenueCat call).
 */

interface Deps {
  /** This phone's backend user id (signing in if needed), null without the backend. */
  userId: () => Promise<string | null>;
  send: (msg: ToNative) => void;
  /** Ask the server to re-read RevenueCat for the signed-in user. */
  sync: () => Promise<void>;
}

export function linker({ userId, send, sync }: Deps) {
  let linked = false;
  // A sync is due once the store app has logged in after a link made here.
  let due = false;
  const link = () =>
    void userId().then(
      (id) => {
        if (!id) return;
        due = true;
        send({ type: 'identity', userId: id });
      },
      () => {},
    );
  return (msg: FromNative) => {
    if (msg.type === 'entitlements' && msg.active.length && !linked) {
      linked = true;
      link();
    }
    if (msg.type === 'purchase' && (msg.result === 'ok' || msg.result === 'restored')) link();
    if (msg.type === 'identified' && due) {
      due = false;
      void sync().catch(() => {});
    }
  };
}
