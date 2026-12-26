import { keptUser } from './cloud';

/*
 * The server's last answers, for as long as the app runs: a page shows them at once and asks again
 * beside it, instead of starting empty at every visit. Only for the user they were given to.
 */
// shortcut: an answer still on its way while the phone changes accounts is kept for the new one until that page asks again (at once, when it opens); note who asked if anything ever stops asking again
const all = new Set<() => void>();

export function lastAnswer<T>() {
  let kept: { user: string | undefined; value: T } | null = null;
  all.add(() => (kept = null));
  return {
    get: () => (kept && kept.user === keptUser()?.id ? kept.value : undefined),
    set: (value: T) => {
      kept = { user: keptUser()?.id, value };
      return value;
    },
  };
}

/** The server forgot this user's data (Delete my data): so does this phone. */
export const forgetAnswers = () => all.forEach((forget) => forget());
