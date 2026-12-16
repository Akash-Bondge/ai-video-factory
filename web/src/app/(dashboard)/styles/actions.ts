"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SaveState } from "@/components/version-form";
import { STYLE_FIELDS } from "@/lib/styles";
import { createClient, getWorkspaceId } from "@/lib/supabase/server";
import { contentOf } from "@/lib/versions";

const Id = z.uuid();
const Content = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  summary: z.string().max(5000), visual_style: z.string().max(5000), camera_and_motion: z.string().max(5000),
  lighting_and_colour: z.string().max(5000), pacing_and_editing: z.string().max(5000), audio_and_narration: z.string().max(5000),
  change_note: z.string().trim().max(500),
});
type Sb = Awaited<ReturnType<typeof createClient>>;

const parse = (form: FormData) =>
  Content.safeParse(Object.fromEntries([...STYLE_FIELDS.map((f) => f.key), "change_note"].map((k) => [k, form.get(k) ?? ""])));

async function current(supabase: Sb, id: string): Promise<Record<string, unknown> | null> {
  const { data } = await supabase.from("style_profiles").select("current:style_profile_versions!style_profiles_current_fk(*)")
    .eq("id", id).maybeSingle();
  return (data?.current as unknown as Record<string, unknown> | null) ?? null;
}

const refresh = (id?: string) => { revalidatePath("/styles"); if (id) revalidatePath(`/styles/${id}`); };

/** Creates a style profile and its first version; used by the form and by "create from analysis". */
export async function insertStyle(content: Record<string, unknown>, note: string, refs: string[] = []): Promise<string | null> {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return null;
  const supabase = await createClient();
  const { data: shell } = await supabase.from("style_profiles").insert({ workspace_id: workspaceId }).select("id").single();
  if (!shell) return null;
  const { error } = await supabase.from("style_profile_versions")
    .insert({ ...content, reference_asset_ids: refs, style_profile_id: shell.id, change_note: note });
  return error ? null : (shell.id as string);
}

export async function createStyle(_prev: SaveState, form: FormData): Promise<SaveState> {
  const parsed = parse(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const { change_note, ...content } = parsed.data;
  const id = await insertStyle(content, change_note || "Created");
  if (!id) return { error: "Could not create the style profile." };
  refresh();
  redirect(`/styles/${id}`);
}

export async function saveStyle(id: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!Id.safeParse(id).success) return { error: "Unknown style profile." };
  const parsed = parse(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const supabase = await createClient();
  const now = await current(supabase, id);
  const { data, error } = await supabase.from("style_profile_versions")
    .insert({ ...parsed.data, style_profile_id: id, reference_asset_ids: (now?.reference_asset_ids as string[]) ?? [] })
    .select("version_number").single();
  if (error || !data) return { error: "Could not save." };
  refresh(id);
  return { saved: data.version_number };
}

export async function restoreStyle(id: string, versionNumber: number) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  const { data: old } = await supabase.from("style_profile_versions").select("*")
    .eq("style_profile_id", id).eq("version_number", versionNumber).maybeSingle();
  if (!old) return;
  await supabase.from("style_profile_versions").insert({
    ...contentOf(STYLE_FIELDS, old, ["reference_asset_ids"]), style_profile_id: id, change_note: `Restored from version ${versionNumber}`,
  });
  refresh(id);
}

export async function setStyleReferences(id: string, form: FormData) {
  if (!Id.safeParse(id).success) return;
  const refs = z.array(z.uuid()).max(50).safeParse(form.getAll("reference_asset_ids"));
  if (!refs.success) return;
  const supabase = await createClient();
  const now = await current(supabase, id);
  if (!now) return;
  const before = [...((now.reference_asset_ids as string[]) ?? [])].sort().join();
  if (before === [...refs.data].sort().join()) return;
  await supabase.from("style_profile_versions").insert({
    ...contentOf(STYLE_FIELDS, now), reference_asset_ids: refs.data, style_profile_id: id, change_note: "Changed reference files",
  });
  refresh(id);
}

export async function setStyleArchived(id: string, archived: boolean) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("style_profiles").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  refresh(id);
}
