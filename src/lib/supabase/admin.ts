import { createClient } from "@supabase/supabase-js";

/**
 * Bypasses row-level security. Only for GitHub data the server has checked itself: a webhook with a valid
 * signature, or a repo the signed-in manager has shown they can open. Never import this from a client component.
 */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
