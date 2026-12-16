"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SaveState } from "@/components/version-form";
import { sceneContext } from "@/lib/scene-context";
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
  shot_size: z.string().trim().max(100),
  camera_angle: z.string().trim().max(100),
  camera_movement: z.string().trim().max(100),
  transition_in: z.string().trim().max(100),
  transition_out: z.string().trim().max(100),
  lighting_preset: z.string().trim().max(100),
  negative_prompt: z.string().max(5000),
  production_approach: z.enum(["", "stills_and_motion", "video_clip", "no_visuals"]).transform((v) => v || null),
  planned_images: z.union([z.literal(""), z.coerce.number().int().min(0).max(50)]).transform((v) => (v === "" ? 0 : v)),
  planned_video_seconds: z.union([z.literal(""), z.coerce.number().min(0).max(600)]).transform((v) => (v === "" ? 0 : v)),
  voice_over: z.string().transform((v) => v === "on"),
  character_ids: z.array(z.uuid()).max(20),
  change_note: z.string().trim().max(500),
});

/** Extra columns copied with a scene's content when duplicating or restoring. */
const SCENE_EXTRA = ["character_ids", "prompt_version_id", "prompt_context"];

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
  const content = contentOf(SCENE_FIELDS, current, SCENE_EXTRA);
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
  // Keep the prompt's provenance; note when the composed prompt was edited by hand.
  const { data: prev } = await supabase.from("scenes")
    .select("current:scene_versions!scenes_current_fk(generation_prompt, prompt_version_id, prompt_context)").eq("id", sceneId).maybeSingle();
  const was = prev?.current as unknown as { generation_prompt: string; prompt_version_id: string | null; prompt_context: Record<string, unknown> | null } | null;
  const provenance = !was?.prompt_version_id ? {} : {
    prompt_version_id: was.prompt_version_id,
    prompt_context: was.generation_prompt === rest.generation_prompt ? was.prompt_context : { ...was.prompt_context, edited_by_hand: true },
  };
  const { data, error } = await supabase
    .from("scene_versions")
    .insert({ ...rest, ...provenance, duration_seconds: duration_seconds === "" ? null : duration_seconds, scene_id: sceneId })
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
    ...contentOf(SCENE_FIELDS, old, SCENE_EXTRA),
    scene_id: sceneId,
    change_note: `Restored from version ${versionNumber}`,
  });
  revalidatePath(`/storyboards/${storyboardId}`);
  revalidatePath(`/storyboards/${storyboardId}/scenes/${sceneId}`);
}

export type ComposeState = { error?: string; saved?: number };
const Compose = z.object({
  prompt_version_id: z.uuid(),
  generation_prompt: z.string().trim().min(1, "The prompt is empty.").max(10000),
  negative_prompt: z.string().max(5000),
});

/** Saves a prompt composed from a template into the scene as a new version, recording what it was built from. */
export async function composeScenePrompt(storyboardId: string, sceneId: string, _prev: ComposeState, form: FormData): Promise<ComposeState> {
  if (!Id.safeParse(storyboardId).success || !Id.safeParse(sceneId).success) return { error: "Unknown scene." };
  const parsed = Compose.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the prompt." };
  const supabase = await createClient();
  const [{ data: sc }, { data: pv }] = await Promise.all([
    supabase.from("scenes").select("current:scene_versions!scenes_current_fk(*)").eq("id", sceneId).eq("storyboard_id", storyboardId).maybeSingle(),
    supabase.from("prompt_versions").select("id, name, version_number").eq("id", parsed.data.prompt_version_id).maybeSingle(),
  ]);
  const current = sc?.current as unknown as (Record<string, unknown> & { character_ids: string[] }) | null;
  if (!current || !pv) return { error: "Scene or template not found." };
  const ctx = await sceneContext(supabase, storyboardId, current);
  const { data, error } = await supabase.from("scene_versions").insert({
    ...contentOf(SCENE_FIELDS, current, ["character_ids"]),
    generation_prompt: parsed.data.generation_prompt,
    negative_prompt: parsed.data.negative_prompt,
    prompt_version_id: pv.id,
    prompt_context: { ...(ctx?.context ?? {}), template: `${pv.name} v${pv.version_number}` },
    scene_id: sceneId,
    change_note: `Prompt composed from “${String(pv.name).slice(0, 80)}” v${pv.version_number}`,
  }).select("version_number").single();
  if (error || !data) return { error: "Could not save." };
  revalidatePath(`/storyboards/${storyboardId}`);
  revalidatePath(`/storyboards/${storyboardId}/scenes/${sceneId}`);
  return { saved: data.version_number };
}
