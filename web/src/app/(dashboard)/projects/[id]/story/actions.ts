"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { SaveState } from "@/components/version-form";
import { CONCEPT_FIELDS, STRUCTURES } from "@/lib/story";
import { createClient } from "@/lib/supabase/server";

const Id = z.uuid();
type Sb = Awaited<ReturnType<typeof createClient>>;

const Concept = z.object({
  title: z.string().trim().min(1, "Concept title is required").max(200),
  premise: z.string().max(5000), hook: z.string().max(2000), theme: z.string().max(2000), tone: z.string().max(1000),
  target_audience: z.string().max(1000), why_original: z.string().max(5000),
  character_ids: z.array(z.uuid()).max(30), research_source_ids: z.array(z.uuid()).max(50),
  change_note: z.string().trim().max(500),
});

function parseConcept(form: FormData) {
  return Concept.safeParse({
    ...Object.fromEntries([...CONCEPT_FIELDS.map((f) => f.key), "change_note"].map((k) => [k, form.get(k) ?? ""])),
    character_ids: form.getAll("character_ids"), research_source_ids: form.getAll("research_source_ids"),
  });
}

async function shellFor(supabase: Sb, table: "story_concepts" | "outlines", projectId: string) {
  const { data } = await supabase.from(table).select("id").eq("project_id", projectId).is("archived_at", null)
    .order("created_at").limit(1).maybeSingle();
  if (data) return data.id as string;
  const { data: created } = await supabase.from(table).insert({ project_id: projectId }).select("id").single();
  return (created?.id as string | undefined) ?? null;
}

const done = (projectId: string) => revalidatePath(`/projects/${projectId}/story`);

export async function saveConcept(projectId: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!Id.safeParse(projectId).success) return { error: "Unknown project." };
  const parsed = parseConcept(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const supabase = await createClient();
  const conceptId = await shellFor(supabase, "story_concepts", projectId);
  if (!conceptId) return { error: "Could not create the concept." };
  const { data, error } = await supabase.from("story_concept_versions")
    .insert({ ...parsed.data, story_concept_id: conceptId }).select("version_number").single();
  if (error || !data) return { error: "Could not save." };
  done(projectId);
  return { saved: data.version_number };
}

export async function restoreConcept(projectId: string, versionNumber: number) {
  if (!Id.safeParse(projectId).success) return;
  const supabase = await createClient();
  const conceptId = await shellFor(supabase, "story_concepts", projectId);
  const { data: old } = await supabase.from("story_concept_versions").select("*")
    .eq("story_concept_id", conceptId).eq("version_number", versionNumber).maybeSingle();
  if (!old) return;
  const copy = Object.fromEntries([...CONCEPT_FIELDS.map((f) => f.key), "character_ids", "research_source_ids"].map((k) => [k, old[k]]));
  await supabase.from("story_concept_versions").insert({ ...copy, story_concept_id: conceptId, change_note: `Restored from version ${versionNumber}` });
  done(projectId);
}

const Beats = z.array(z.object({ label: z.string().trim().max(200), text: z.string().max(5000) })).max(100);
const Outline = z.object({
  title: z.string().trim().min(1, "Outline title is required").max(200),
  structure: z.enum(Object.keys(STRUCTURES) as [keyof typeof STRUCTURES]),
  beats: z.string().transform((s, ctx) => {
    try { return Beats.parse(JSON.parse(s)); } catch { ctx.addIssue({ code: "custom", message: "Beats are invalid." }); return z.NEVER; }
  }),
  change_note: z.string().trim().max(500).default(""),
});

export async function saveOutline(projectId: string, _prev: SaveState, form: FormData): Promise<SaveState> {
  if (!Id.safeParse(projectId).success) return { error: "Unknown project." };
  const parsed = Outline.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the outline." };
  const supabase = await createClient();
  const outlineId = await shellFor(supabase, "outlines", projectId);
  if (!outlineId) return { error: "Could not create the outline." };
  const { data, error } = await supabase.from("outline_versions")
    .insert({ ...parsed.data, outline_id: outlineId }).select("version_number").single();
  if (error || !data) return { error: "Could not save." };
  done(projectId);
  return { saved: data.version_number };
}

export async function restoreOutline(projectId: string, versionNumber: number) {
  if (!Id.safeParse(projectId).success) return;
  const supabase = await createClient();
  const outlineId = await shellFor(supabase, "outlines", projectId);
  const { data: old } = await supabase.from("outline_versions").select("title, structure, beats")
    .eq("outline_id", outlineId).eq("version_number", versionNumber).maybeSingle();
  if (!old) return;
  await supabase.from("outline_versions").insert({ ...old, outline_id: outlineId, change_note: `Restored from version ${versionNumber}` });
  done(projectId);
}

export type ReviewState = { error?: string; saved?: boolean };
const Review = z.object({
  concept_version_id: z.uuid(),
  similar_works_checked: z.string().trim().max(5000),
  differences: z.string().trim().max(5000),
  no_copied_text: z.literal("on").optional(),
  sources_for_facts_only: z.literal("on").optional(),
  no_impersonation: z.literal("on").optional(),
  decision: z.enum(["passed", "needs_work"]),
  notes: z.string().trim().max(5000).default(""),
});

export async function recordOriginalityReview(projectId: string, _prev: ReviewState, form: FormData): Promise<ReviewState> {
  const parsed = Review.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Check the review fields." };
  const d = parsed.data;
  if (d.decision === "passed" && !(d.no_copied_text && d.sources_for_facts_only && d.no_impersonation && d.similar_works_checked && d.differences)) {
    return { error: "To pass, tick all three confirmations and describe the similar works and how this differs." };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("originality_reviews").insert({
    ...d, no_copied_text: Boolean(d.no_copied_text), sources_for_facts_only: Boolean(d.sources_for_facts_only),
    no_impersonation: Boolean(d.no_impersonation),
  });
  if (error) return { error: "Could not record the review." };
  done(projectId);
  return { saved: true };
}
