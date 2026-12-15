// The app asks: "delete my account and everything in it". Only for the signed-in caller, who must
// type their username (or email) again. Deployed with JWT checks on (the default). Not deployed by
// this repository's work: the owner deploys it with the accounts migration. The handling is
// _shared/handlers.ts.
import { handleDeleteAccount, type DeleteDb } from '../_shared/handlers.ts';
import { serviceClient } from '../_shared/supabase.ts';

Deno.serve((req) => handleDeleteAccount(req, { db: () => serviceClient() as unknown as DeleteDb }));
