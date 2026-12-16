"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SaveState } from "@/components/version-form";
import { createClient } from "@/lib/supabase/server";

const Id = z.uuid();
type Sb = Awaited<ReturnType<typeof createClient>>;

const Blocks = z.array(z.object({
  type: z.enum(["scene", "narration", "dialogue", "description"]),
  text: z.string().max(10000),
  character_id: z.uuid().nullable().optional(),
})).max(2000);

const Input = z.object({
  title: z.string().trim().min(1, "Script title is required").max(200),
  blocks: z.string().max(5_000_000).transform((s, ctx) => {
    try { return Blocks.parse(JSON.parse(s)); } catch { ctx.addIssue({ code: "custom", message: "The script could not be read." }); return z.NEVER; }
  }),
  change_note: z.string().trim().max(500).default(""),
});

async function scriptFor(supabase: Sb, projectId: string): Promise<string | null> {
  const { data } = await supabase.from("scripts").select("id").eq("project_id", projectId).is("archived_at", null)
    .order("created_at").limit(1).maybeSingle();
  if (data) return data.id as string;
  const { data: created } = await supabase.from("scripts").insert({ project_id: projectId }).select("id").single();
  return (created?.id as string | undefined) ?? null;
}

const done = (projectId: string) => revalidatePath(`/projects/${projectId}/script`);

export async function saveScript(projectId: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!Id.safeParse(projectId).success) return { error: "Unknown project." };
  const parsed = Input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the script." };
  const blocks = parsed.data.blocks.map((b) => ({ type: b.type, text: b.text, ...(b.type === "dialogue" ? { character_id: b.character_id ?? null } : {}) }));
  const supabase = await createClient();
  const scriptId = await scriptFor(supabase, projectId);
  if (!scriptId) return { error: "Could not create the script." };
  const { data, error } = await supabase.from("script_versions")
    .insert({ script_id: scriptId, title: parsed.data.title, blocks, change_note: parsed.data.change_note })
    .select("version_number").single();
  if (error || !data) return { error: "Could not save." };
  done(projectId);
  return { saved: data.version_number };
}

export async function restoreScript(projectId: string, versionNumber: number) {
  if (!Id.safeParse(projectId).success) return;
  const supabase = await createClient();
  const scriptId = await scriptFor(supabase, projectId);
  const { data: old } = await supabase.from("script_versions").select("title, blocks")
    .eq("script_id", scriptId).eq("version_number", versionNumber).maybeSingle();
  if (!old) return;
  await supabase.from("script_versions").insert({ ...old, script_id: scriptId, change_note: `Restored from version ${versionNumber}` });
  done(projectId);
}

export async function setWordsPerMinute(projectId: string, form: FormData) {
  const wpm = z.coerce.number().int().min(60).max(300).safeParse(form.get("words_per_minute"));
  if (!Id.safeParse(projectId).success || !wpm.success) return;
  const supabase = await createClient();
  const scriptId = await scriptFor(supabase, projectId);
  await supabase.from("scripts").update({ words_per_minute: wpm.data }).eq("id", scriptId);
  done(projectId);
}

export type BreakdownState = { error?: string };
export async function createBreakdown(projectId: string, scriptId: string): Promise<BreakdownState> {
  if (!Id.safeParse(projectId).success || !Id.safeParse(scriptId).success) return { error: "Unknown script." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_scene_breakdown", { p_script: scriptId });
  if (error) {
    if (error.message.startsWith("script_not_approved")) return { error: "Approve the current script version first." };
    if (error.message.startsWith("script_has_no_scenes")) return { error: "Add at least one scene heading first." };
    return { error: "Could not create the scenes." };
  }
  revalidatePath("/storyboards");
  redirect(`/storyboards/${data}`);
}
