import "server-only";
import { createClient } from "@/lib/supabase/server";

export const backendUrl = () => process.env.BACKEND_URL ?? "http://localhost:8000";

/**
 * The logged-in user's access token, for calls to the FastAPI backend.
 * Only call after the user has been verified (the dashboard layout does this).
 */
export async function getAccessToken(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
