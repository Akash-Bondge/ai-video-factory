"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseTags } from "@/lib/research";
import { createClient, getWorkspaceId } from "@/lib/supabase/server";

export type FormState = { error?: string; saved?: boolean };
const Id = z.uuid();

const IdeaInput = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  logline: z.string().trim().max(1000).default(""),
  category: z.string().trim().max(100).default(""),
  audience: z.string().trim().max(500).default(""),
  tags: z.string().max(1000).default(""),
  notes: z.string().max(10000).default(""),
});

export async function createIdea(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = IdeaInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const workspace_id = await getWorkspaceId();
  if (!workspace_id) return { error: "No workspace found." };
  const supabase = await createClient();
  const { error } = await supabase.from("ideas").insert({ ...parsed.data, tags: parseTags(parsed.data.tags), workspace_id });
  if (error) return { error: "Could not save the idea." };
  revalidatePath("/ideas");
  return { saved: true };
}

export async function updateIdea(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  if (!Id.safeParse(id).success) return { error: "Unknown idea." };
  const parsed = IdeaInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { error, count } = await supabase.from("ideas")
    .update({ ...parsed.data, tags: parseTags(parsed.data.tags) }, { count: "exact" }).eq("id", id);
  if (error || !count) return { error: "Could not save." };
  revalidatePath("/ideas");
  revalidatePath(`/ideas/${id}`);
  return { saved: true };
}

export async function setIdeaStatus(id: string, status: "new" | "shortlisted" | "rejected") {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("ideas").update({ status }).eq("id", id).neq("status", "promoted");
  revalidatePath("/ideas");
  revalidatePath(`/ideas/${id}`);
}

export async function setIdeaArchived(id: string, archived: boolean) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("ideas").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  revalidatePath("/ideas");
  revalidatePath(`/ideas/${id}`);
}

export async function promoteIdea(id: string, form: FormData) {
  const format = z.enum(["short_vertical_9_16", "long_horizontal_16_9"]).safeParse(form.get("video_format"));
  if (!Id.safeParse(id).success || !format.success) return;
  const supabase = await createClient();
  const { data: projectId, error } = await supabase.rpc("promote_idea", { p_idea: id, p_video_format: format.data });
  if (error || !projectId) return;
  revalidatePath("/ideas");
  revalidatePath("/projects");
  redirect(`/projects/${projectId}`);
}
