// The app asks: "delete my account and everything in it". Only for the signed-in caller, who must
// type their username (or email) again. Deployed with JWT checks on (the default). Not deployed by
// this repository's work: the owner deploys it with the accounts migration. The handling is
// _shared/handlers.ts.
//
// Secrets, only for accounts with Sign in with Apple (docs/PHASE4_ACCOUNTS.md): APPLE_TEAM_ID,
// APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 file's text) and APPLE_CLIENT_ID (the app's bundle id).
// Without them deletion works, and the app tells the user how to remove prost at Apple themselves.
import { revokeApple } from '../_shared/apple.ts';
import { handleDeleteAccount, type DeleteDb } from '../_shared/handlers.ts';
import { env, serviceClient } from '../_shared/supabase.ts';

const key = { teamId: env('APPLE_TEAM_ID'), keyId: env('APPLE_KEY_ID'), privateKey: env('APPLE_PRIVATE_KEY'), clientId: env('APPLE_CLIENT_ID') };

Deno.serve((req) =>
  handleDeleteAccount(req, {
    db: () => serviceClient() as unknown as DeleteDb,
    revoke: Object.values(key).every(Boolean) ? (code, subject) => revokeApple(code, subject, key) : undefined,
  }),
);
