"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SaveState } from "@/components/version-form";
import { isKind, KINDS, variablesIn } from "@/lib/prompts";
import { createClient, getWorkspaceId } from "@/lib/supabase/server";

const Id = z.uuid();
const Content = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  purpose: z.string().max(1000).optional(),
  description: z.string().max(2000).optional(),
  body: z.string().trim().min(1, "The text cannot be empty").max(50000),
  change_note: z.string().trim().max(500),
});

function parse(kind: keyof typeof KINDS, form: FormData) {
  const keys = [...KINDS[kind].fields.map((f) => f.key), "change_note"];
  const parsed = Content.safeParse(Object.fromEntries(keys.map((k) => [k, form.get(k) ?? ""])));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." } as const;
  const row: Record<string, unknown> = { ...parsed.data };
  if (kind === "prompt") {
    if (String(row.body).length > 20000) return { error: "Prompts are limited to 20,000 characters." } as const;
    row.variables = variablesIn(String(row.body));
  }
  return { row } as const;
}

export async function createEntry(kind: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!isKind(kind)) return { error: "Unknown type." };
  const k = KINDS[kind];
  const p = parse(kind, form);
  if ("error" in p) return { error: p.error };
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return { error: "No workspace found." };
  const supabase = await createClient();
  const { data: shell, error } = await supabase.from(k.shell).insert({ workspace_id: workspaceId }).select("id").single();
  if (error || !shell) return { error: "Could not create it." };
  const { error: vErr } = await supabase.from(k.versions).insert({ ...p.row, [k.fk]: shell.id, change_note: p.row.change_note || "Created" });
  if (vErr) return { error: "Could not save the first version." };
  revalidatePath("/prompts");
  redirect(`/prompts/${kind}/${shell.id}`);
}

export async function saveEntry(kind: string, id: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!isKind(kind) || !Id.safeParse(id).success) return { error: "Unknown item." };
  const k = KINDS[kind];
  const p = parse(kind, form);
  if ("error" in p) return { error: p.error };
  const supabase = await createClient();
  const { data, error } = await supabase.from(k.versions).insert({ ...p.row, [k.fk]: id }).select("version_number").single();
  if (error || !data) return { error: "Could not save." };
  revalidatePath(`/prompts/${kind}/${id}`);
  revalidatePath("/prompts");
  return { saved: data.version_number };
}

export async function restoreEntry(kind: string, id: string, versionNumber: number) {
  if (!isKind(kind) || !Id.safeParse(id).success) return;
  const k = KINDS[kind];
  const supabase = await createClient();
  const { data: old } = await supabase.from(k.versions).select("*").eq(k.fk, id).eq("version_number", versionNumber).maybeSingle();
  if (!old) return;
  const copy: Record<string, unknown> = Object.fromEntries(k.fields.map((f) => [f.key, old[f.key]]));
  if (kind === "prompt") copy.variables = old.variables;
  await supabase.from(k.versions).insert({ ...copy, [k.fk]: id, change_note: `Restored from version ${versionNumber}` });
  revalidatePath(`/prompts/${kind}/${id}`);
  revalidatePath("/prompts");
}

export async function setEntryArchived(kind: string, id: string, archived: boolean) {
  if (!isKind(kind) || !Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from(KINDS[kind].shell).update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  revalidatePath(`/prompts/${kind}/${id}`);
  revalidatePath("/prompts");
}
