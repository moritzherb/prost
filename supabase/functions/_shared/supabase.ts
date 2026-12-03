// The project's service-role client for Edge Functions. Deno only (not used by the app's tests).
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

export const env = (name: string) => Deno.env.get(name) ?? '';

/** The project's secret key (acts as service_role): the new `default` secret key, else the legacy one (retired end of 2026). */
function secretKey() {
  try {
    return JSON.parse(env('SUPABASE_SECRET_KEYS'))['default'] ?? env('SUPABASE_SERVICE_ROLE_KEY');
  } catch {
    return env('SUPABASE_SERVICE_ROLE_KEY');
  }
}

export const serviceClient = () => createClient(env('SUPABASE_URL'), secretKey(), { auth: { persistSession: false } });
