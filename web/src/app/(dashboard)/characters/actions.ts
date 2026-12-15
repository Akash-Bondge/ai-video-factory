"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SaveState } from "@/components/version-form";
import { CHARACTER_FIELDS } from "@/lib/characters";
import { createClient, getWorkspaceId } from "@/lib/supabase/server";
import { contentOf } from "@/lib/versions";

const Id = z.uuid();
const Content = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  description: z.string().max(5000),
  physical_appearance: z.string().max(5000),
  clothing: z.string().max(5000),
  colour_details: z.string().max(2000),
  personality: z.string().max(5000),
  voice_profile: z.string().max(2000),
  instructions: z.string().max(5000),
  change_note: z.string().trim().max(500),
});

function parse(form: FormData) {
  const raw = Object.fromEntries([...CHARACTER_FIELDS.map((f) => f.key), "change_note"].map((k) => [k, form.get(k) ?? ""]));
  return Content.safeParse(raw);
}

async function currentImages(supabase: Awaited<ReturnType<typeof createClient>>, characterId: string): Promise<string[]> {
  const { data } = await supabase
    .from("characters")
    .select("current:character_versions!characters_current_fk(reference_asset_ids)")
    .eq("id", characterId)
    .maybeSingle();
  const current = data?.current as unknown as { reference_asset_ids: string[] } | null;
  return current?.reference_asset_ids ?? [];
}

export async function createCharacter(_prev: SaveState, form: FormData): Promise<SaveState> {
  const parsed = parse(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return { error: "No workspace found." };
  const supabase = await createClient();
  const { data: shell, error } = await supabase.from("characters").insert({ workspace_id: workspaceId }).select("id").single();
  if (error || !shell) return { error: "Could not create the character." };
  const { change_note, ...content } = parsed.data;
  const { error: vErr } = await supabase
    .from("character_versions")
    .insert({ ...content, character_id: shell.id, change_note: change_note || "Created" });
  if (vErr) return { error: "Could not save the first version." };
  revalidatePath("/characters");
  redirect(`/characters/${shell.id}`);
}

export async function saveCharacter(id: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!Id.safeParse(id).success) return { error: "Unknown character." };
  const parsed = parse(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const supabase = await createClient();
  const images = await currentImages(supabase, id);
  const { data, error } = await supabase
    .from("character_versions")
    .insert({ ...parsed.data, character_id: id, reference_asset_ids: images })
    .select("version_number")
    .single();
  if (error || !data) return { error: "Could not save." };
  revalidatePath(`/characters/${id}`);
  revalidatePath("/characters");
  return { saved: data.version_number };
}

async function newVersionFrom(id: string, changes: Record<string, unknown>, note: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("characters")
    .select("current:character_versions!characters_current_fk(*)")
    .eq("id", id)
    .maybeSingle();
  const current = data?.current as unknown as Record<string, unknown> | null;
  if (!current) return;
  await supabase.from("character_versions").insert({
    ...contentOf(CHARACTER_FIELDS, current, ["reference_asset_ids"]),
    ...changes,
    character_id: id,
    change_note: note,
  });
  revalidatePath(`/characters/${id}`);
  revalidatePath("/characters");
}

export async function restoreCharacter(id: string, versionNumber: number) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  const { data: old } = await supabase
    .from("character_versions")
    .select("*")
    .eq("character_id", id)
    .eq("version_number", versionNumber)
    .maybeSingle();
  if (!old) return;
  await supabase.from("character_versions").insert({
    ...contentOf(CHARACTER_FIELDS, old, ["reference_asset_ids"]),
    character_id: id,
    change_note: `Restored from version ${versionNumber}`,
  });
  revalidatePath(`/characters/${id}`);
  revalidatePath("/characters");
}

export async function attachImage(id: string, assetId: string) {
  if (!Id.safeParse(id).success || !Id.safeParse(assetId).success) return;
  const supabase = await createClient();
  const images = await currentImages(supabase, id);
  if (images.includes(assetId)) return;
  await newVersionFrom(id, { reference_asset_ids: [...images, assetId] }, "Added a reference image");
}

export async function detachImage(id: string, assetId: string) {
  if (!Id.safeParse(id).success || !Id.safeParse(assetId).success) return;
  const supabase = await createClient();
  const images = await currentImages(supabase, id);
  await newVersionFrom(id, { reference_asset_ids: images.filter((a) => a !== assetId) }, "Removed a reference image");
}

export async function setCharacterArchived(id: string, archived: boolean) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("characters").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  revalidatePath(`/characters/${id}`);
  revalidatePath("/characters");
}
