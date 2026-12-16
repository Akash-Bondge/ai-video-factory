"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { NOTE_TYPES, parseTags, SOURCE_TYPES } from "@/lib/research";
import { createClient, getWorkspaceId } from "@/lib/supabase/server";

export type FormState = { error?: string; saved?: boolean };
const Id = z.uuid();
const optId = z.union([z.literal(""), z.uuid()]).default("");
const optDate = z.union([z.literal(""), z.iso.date()]).default("");

const SourceInput = z.object({
  title: z.string().trim().min(1, "Title is required").max(300),
  source_type: z.enum(Object.keys(SOURCE_TYPES) as [keyof typeof SOURCE_TYPES]),
  url: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2000)]).default(""),
  author: z.string().trim().max(300).default(""),
  published_on: optDate,
  accessed_on: optDate,
  summary: z.string().max(10000).default(""),
  key_facts: z.string().max(10000).default(""),
  usage_notes: z.string().max(5000).default(""),
  reliability: z.union([z.literal(""), z.coerce.number().int().min(1).max(5)]).default(""),
  tags: z.string().max(1000).default(""),
  project_id: optId,
  idea_id: optId,
});

function sourceRow(d: z.infer<typeof SourceInput>) {
  return {
    ...d,
    url: d.url || null,
    published_on: d.published_on || null,
    accessed_on: d.accessed_on || new Date().toISOString().slice(0, 10),
    reliability: d.reliability === "" ? null : d.reliability,
    tags: parseTags(d.tags),
    project_id: d.project_id || null,
    idea_id: d.idea_id || null,
  };
}

export async function createSource(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = SourceInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const workspace_id = await getWorkspaceId();
  if (!workspace_id) return { error: "No workspace found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("research_sources").insert({ ...sourceRow(parsed.data), workspace_id }).select("id").single();
  if (error || !data) return { error: "Could not save the source." };
  revalidatePath("/research");
  redirect(`/research/sources/${data.id}`);
}

export async function updateSource(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  if (!Id.safeParse(id).success) return { error: "Unknown source." };
  const parsed = SourceInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("research_sources").update(sourceRow(parsed.data), { count: "exact" }).eq("id", id);
  if (error || !count) return { error: "Could not save." };
  revalidatePath("/research");
  revalidatePath(`/research/sources/${id}`);
  return { saved: true };
}

const NoteInput = z.object({
  title: z.string().trim().min(1, "Title is required").max(300),
  note_type: z.enum(Object.keys(NOTE_TYPES) as [keyof typeof NOTE_TYPES]),
  body: z.string().max(20000).default(""),
  tags: z.string().max(1000).default(""),
  project_id: optId,
  idea_id: optId,
});

function noteRow(d: z.infer<typeof NoteInput>, sourceIds: string[]) {
  return { ...d, tags: parseTags(d.tags), project_id: d.project_id || null, idea_id: d.idea_id || null,
           source_ids: sourceIds.filter((s) => Id.safeParse(s).success).slice(0, 50) };
}

export async function createNote(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = NoteInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const workspace_id = await getWorkspaceId();
  if (!workspace_id) return { error: "No workspace found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("research_notes")
    .insert({ ...noteRow(parsed.data, form.getAll("source_ids").map(String)), workspace_id }).select("id").single();
  if (error || !data) return { error: "Could not save the note." };
  revalidatePath("/research");
  redirect(`/research/notes/${data.id}`);
}

export async function updateNote(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  if (!Id.safeParse(id).success) return { error: "Unknown note." };
  const parsed = NoteInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("research_notes")
    .update(noteRow(parsed.data, form.getAll("source_ids").map(String)), { count: "exact" }).eq("id", id);
  if (error || !count) return { error: "Could not save." };
  revalidatePath("/research");
  revalidatePath(`/research/notes/${id}`);
  return { saved: true };
}

export async function setResearchArchived(table: "research_sources" | "research_notes", id: string, archived: boolean) {
  if (!Id.safeParse(id).success || !["research_sources", "research_notes"].includes(table)) return;
  const supabase = await createClient();
  await supabase.from(table).update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  revalidatePath("/research");
  revalidatePath(`/research/${table === "research_sources" ? "sources" : "notes"}/${id}`);
}
