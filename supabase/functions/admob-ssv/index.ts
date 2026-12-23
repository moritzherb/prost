// AdMob server-side verification for rewarded ads. AdMob calls this URL (set on the rewarded ad
// unit in AdMob, "Server-side verification") after a user earned a reward. The signature is checked
// against Google's published keys, then public.ad_reward pays the ticket once. The handling is
// _shared/admob.ts.
//
// No secrets of its own: it uses the project's service key, like the other functions. ADMOB_SSV_UNITS
// lists our rewarded ad units (the numbers after the slash, with commas); without it nothing pays.
// Deploy without JWT checks (AdMob has no Supabase token): see docs/PHASE5_ECONOMY.md 5.7.
import { cachedKeys, handleAdmobSsv } from '../_shared/admob.ts';
import { env, serviceClient } from '../_shared/supabase.ts';

const keys = cachedKeys();

Deno.serve((req) =>
  handleAdmobSsv(req, {
    units: env('ADMOB_SSV_UNITS').split(',').map((s) => s.trim()).filter(Boolean),
    keys,
    reward: async (ticket, user, transaction) => {
      const { data, error } = await serviceClient().rpc('ad_reward', { p_ticket: ticket, p_user: user, p_transaction: transaction });
      if (error) throw error;
      return String(data);
    },
  }),
);
