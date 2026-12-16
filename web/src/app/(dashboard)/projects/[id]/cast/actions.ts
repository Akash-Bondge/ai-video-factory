"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const Id = z.uuid();
const done = (projectId: string) => revalidatePath(`/projects/${projectId}/cast`);

export async function setProjectStyle(projectId: string, form: FormData) {
  const style = form.get("style_profile_id");
  if (!Id.safeParse(projectId).success || (style && !Id.safeParse(style).success)) return;
  const supabase = await createClient();
  await supabase.from("projects").update({ style_profile_id: style || null }).eq("id", projectId);
  done(projectId);
}

export async function addToCast(projectId: string, form: FormData) {
  const parsed = z.object({ character_id: z.uuid(), role: z.string().trim().max(200) }).safeParse(Object.fromEntries(form));
  if (!Id.safeParse(projectId).success || !parsed.success) return;
  const supabase = await createClient();
  await supabase.from("project_cast").insert({ project_id: projectId, ...parsed.data });
  done(projectId);
}

export async function removeFromCast(projectId: string, castId: string) {
  if (!Id.safeParse(projectId).success || !Id.safeParse(castId).success) return;
  const supabase = await createClient();
  await supabase.from("project_cast").update({ removed_at: new Date().toISOString() }).eq("id", castId);
  done(projectId);
}
