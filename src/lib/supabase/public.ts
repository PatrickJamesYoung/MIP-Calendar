import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Cookie-free Supabase client for anonymous, public reads.
 *
 * Use this where there is no visitor session to preserve: the sitemap,
 * share-card images, and search landing pages. Row-level security still
 * applies, so it can only see published events and public lookup tables.
 */
export function createPublicClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}
