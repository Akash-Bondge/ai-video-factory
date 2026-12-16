import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Projects, ideas and sources to choose from in research forms. */
export async function researchOptions() {
  const supabase = await createClient();
  const [{ data: projects }, { data: ideas }, { data: sources }] = await Promise.all([
    supabase.from("projects").select("id, name").is("archived_at", null).order("name"),
    supabase.from("ideas").select("id, title").is("archived_at", null).order("title"),
    supabase.from("research_sources").select("id, title").is("archived_at", null).order("title"),
  ]);
  return {
    projects: (projects ?? []).map((p) => ({ id: p.id as string, name: p.name as string })),
    ideas: (ideas ?? []).map((i) => ({ id: i.id as string, name: i.title as string })),
    sources: (sources ?? []).map((s) => ({ id: s.id as string, name: s.title as string })),
  };
}
