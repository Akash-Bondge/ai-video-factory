"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ProjectInput } from "@/lib/projects";
import { createClient, getWorkspaceId } from "@/lib/supabase/server";

export type FormState = { error?: string; fieldErrors?: Record<string, string>; saved?: boolean };

function parse(formData: FormData) {
  const raw = Object.fromEntries(
    ["name", "description", "content_category", "target_audience", "language", "video_format",
     "target_duration_seconds", "status", "budget_allocation_usd"].map((k) => [k, formData.get(k) ?? undefined]),
  );
  return ProjectInput.safeParse(raw);
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

export async function createProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parse(formData);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return { error: "No workspace found for this account." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .insert({ ...parsed.data, workspace_id: workspaceId })
    .select("id")
    .single();
  if (error) return { error: "The project could not be saved. Please try again." };

  revalidatePath("/projects");
  redirect(`/projects/${data.id}`);
}

const Id = z.uuid();

export async function updateProject(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!Id.safeParse(id).success) return { error: "Unknown project." };
  const parsed = parse(formData);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("projects")
    .update(parsed.data, { count: "exact" })
    .eq("id", id);
  if (error || count === 0) return { error: "The project could not be saved. Please try again." };

  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  return { saved: true };
}

export async function setArchived(id: string, archived: boolean) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase
    .from("projects")
    .update({ status: archived ? "archived" : "idea" })
    .eq("id", id);
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
}
