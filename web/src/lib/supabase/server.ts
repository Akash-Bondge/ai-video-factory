import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

function requireEnv(name: "SUPABASE_URL" | "SUPABASE_PUBLISHABLE_KEY"): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in the root .env file`);
  return value;
}

export const supabaseUrl = () => requireEnv("SUPABASE_URL");
export const supabasePublishableKey = () => requireEnv("SUPABASE_PUBLISHABLE_KEY");

/**
 * Supabase client acting as the logged-in user. Uses only the publishable key,
 * so every query is filtered by Row Level Security. The secret key is never used here.
 */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}

/** Returns the verified user, or null. */
export async function getUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

/** The user's workspace (the single personal workspace in the first release). */
export async function getWorkspaceId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("workspace_members").select("workspace_id").limit(1).maybeSingle();
  return data?.workspace_id ?? null;
}
