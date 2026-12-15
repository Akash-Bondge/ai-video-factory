"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SaveState } from "@/components/version-form";
import { SCENE_FIELDS, SCENE_STATUSES } from "@/lib/scenes";
import { createClient } from "@/lib/supabase/server";
import { contentOf } from "@/lib/versions";

const Id = z.uuid();
type Sb = Awaited<ReturnType<typeof createClient>>;

const SceneContent = z.object({
  title: z.string().trim().min(1, "Scene title is required").max(200),
  script_reference: z.string().max(5000),
  description: z.string().max(10000),
  background: z.string().max(5000),
  visual_instructions: z.string().max(5000),
  camera_instructions: z.string().max(5000),
  lighting: z.string().max(2000),
  colour_palette: z.string().max(2000),
  duration_seconds: z.union([z.literal(""), z.coerce.number().positive().max(3600)]),
  aspect_ratio: z.enum(["9:16", "16:9"]),
  generation_prompt: z.string().max(10000),
  character_ids: z.array(z.uuid()).max(20),
  change_note: z.string().trim().max(500),
});

export async function createStoryboard(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const parsed = z
    .object({ project_id: z.uuid("Choose a project"), title: z.string().trim().min(1, "Title is required").max(200) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  // workspace_id is filled in by the database from the project.
  const { data, error } = await supabase
    .from("storyboards")
    .insert(parsed.data)
    .select("id")
    .single();
  if (error || !data) return { error: "Could not create the storyboard." };
  revalidatePath("/storyboards");
  redirect(`/storyboards/${data.id}`);
}

export async function setStoryboardArchived(id: string, archived: boolean) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("storyboards").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  revalidatePath("/storyboards");
  revalidatePath(`/storyboards/${id}`);
}

async function nextPosition(supabase: Sb, storyboardId: string) {
  const { data } = await supabase
    .from("scenes")
    .select("position")
    .eq("storyboard_id", storyboardId)
    .order("position", { ascending: false })
    .limit(1);
  return (data?.[0]?.position ?? 0) + 1;
}

async function newScene(supabase: Sb, storyboardId: string, content: Record<string, unknown>, note: string) {
  const { data: scene, error } = await supabase
    .from("scenes")
    .insert({
      storyboard_id: storyboardId,
      position: await nextPosition(supabase, storyboardId), // workspace_id is filled in by the database
    })
    .select("id")
    .single();
  if (error || !scene) return null;
  const { error: vErr } = await supabase.from("scene_versions").insert({ ...content, scene_id: scene.id, change_note: note });
  return vErr ? null : scene.id;
}

export async function addScene(storyboardId: string) {
  if (!Id.safeParse(storyboardId).success) return;
  const supabase = await createClient();
  const id = await newScene(supabase, storyboardId, { title: "New scene" }, "Created");
  revalidatePath(`/storyboards/${storyboardId}`);
  if (id) redirect(`/storyboards/${storyboardId}/scenes/${id}`);
}

export async function duplicateScene(storyboardId: string, sceneId: string) {
  if (!Id.safeParse(storyboardId).success || !Id.safeParse(sceneId).success) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("scenes")
    .select("current:scene_versions!scenes_current_fk(*)")
    .eq("id", sceneId)
    .maybeSingle();
  const current = data?.current as unknown as Record<string, unknown> | null;
  if (!current) return;
  const content = contentOf(SCENE_FIELDS, current, ["character_ids", "prompt_version_id"]);
  await newScene(supabase, storyboardId, { ...content, title: `${String(current.title).slice(0, 190)} (copy)` },
    `Duplicated from a scene (version ${current.version_number})`);
  revalidatePath(`/storyboards/${storyboardId}`);
}

export async function moveScene(storyboardId: string, sceneId: string, direction: "up" | "down") {
  if (!Id.safeParse(storyboardId).success || !Id.safeParse(sceneId).success) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("scenes")
    .select("id, position")
    .eq("storyboard_id", storyboardId)
    .is("archived_at", null)
    .order("position");
  const list = data ?? [];
  const i = list.findIndex((s) => s.id === sceneId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  // Renumber 1..n so positions stay tidy.
  await Promise.all(
    list.map((s, idx) => (s.position === idx + 1 ? null : supabase.from("scenes").update({ position: idx + 1 }).eq("id", s.id))),
  );
  revalidatePath(`/storyboards/${storyboardId}`);
}

export async function setSceneArchived(storyboardId: string, sceneId: string, archived: boolean) {
  if (!Id.safeParse(sceneId).success) return;
  const supabase = await createClient();
  await supabase.from("scenes").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", sceneId);
  revalidatePath(`/storyboards/${storyboardId}`);
  revalidatePath(`/storyboards/${storyboardId}/scenes/${sceneId}`);
}

export async function setSceneStatus(storyboardId: string, sceneId: string, form: FormData) {
  const status = z.enum(Object.keys(SCENE_STATUSES) as [keyof typeof SCENE_STATUSES]).safeParse(form.get("status"));
  if (!Id.safeParse(sceneId).success || !status.success) return;
  const supabase = await createClient();
  await supabase.from("scenes").update({ status: status.data }).eq("id", sceneId);
  revalidatePath(`/storyboards/${storyboardId}`);
  revalidatePath(`/storyboards/${storyboardId}/scenes/${sceneId}`);
}

export async function saveScene(storyboardId: string, sceneId: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!Id.safeParse(sceneId).success) return { error: "Unknown scene." };
  const raw = {
    ...Object.fromEntries([...SCENE_FIELDS.map((f) => f.key), "change_note"].map((k) => [k, form.get(k) ?? ""])),
    character_ids: form.getAll("character_ids"),
  };
  const parsed = SceneContent.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const { duration_seconds, ...rest } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("scene_versions")
    .insert({ ...rest, duration_seconds: duration_seconds === "" ? null : duration_seconds, scene_id: sceneId })
    .select("version_number")
    .single();
  if (error || !data) return { error: "Could not save." };
  revalidatePath(`/storyboards/${storyboardId}`);
  revalidatePath(`/storyboards/${storyboardId}/scenes/${sceneId}`);
  return { saved: data.version_number };
}

export async function restoreScene(storyboardId: string, sceneId: string, versionNumber: number) {
  if (!Id.safeParse(sceneId).success) return;
  const supabase = await createClient();
  const { data: old } = await supabase
    .from("scene_versions")
    .select("*")
    .eq("scene_id", sceneId)
    .eq("version_number", versionNumber)
    .maybeSingle();
  if (!old) return;
  await supabase.from("scene_versions").insert({
    ...contentOf(SCENE_FIELDS, old, ["character_ids", "prompt_version_id"]),
    scene_id: sceneId,
    change_note: `Restored from version ${versionNumber}`,
  });
  revalidatePath(`/storyboards/${storyboardId}`);
  revalidatePath(`/storyboards/${storyboardId}/scenes/${sceneId}`);
}
