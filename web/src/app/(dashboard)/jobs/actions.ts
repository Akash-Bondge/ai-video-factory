"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type QueueState = { error?: string; message?: string };

const Input = z.object({
  project_id: z.uuid("Choose a project"),
  label: z.string().trim().min(1, "Give the job a label").max(100),
  seconds: z.coerce.number().int().min(1).max(600),
  fail_attempts: z.coerce.number().int().min(0).max(5),
});

export async function queueDummyJob(_prev: QueueState, form: FormData): Promise<QueueState> {
  const parsed = Input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const { project_id, label, seconds, fail_attempts } = parsed.data;
  const supabase = await createClient();
  const { data: provider } = await supabase.from("providers").select("id").eq("key", "dummy").maybeSingle();
  if (!provider) return { error: "The dummy provider is missing." };
  const { error } = await supabase.from("jobs").insert({
    project_id,
    provider_id: provider.id,
    kind: "dummy.render",
    label,
    payload: { seconds, fail_attempts },
    // Same project + label = same job: prevents accidental double-queuing.
    idempotency_key: `dummy.render:${project_id}:${label.toLowerCase()}`,
  });
  if (error?.code === "23505") return { error: `A job labelled “${label}” already exists for this project.` };
  if (error) return { error: "Could not queue the job." };
  revalidatePath("/jobs");
  return { message: `Queued “${label}”. Start the worker (pnpm dev:worker) if it is not running.` };
}

export async function jobAction(jobId: string, action: "cancel" | "pause" | "resume" | "retry") {
  if (!z.uuid().safeParse(jobId).success) return;
  const supabase = await createClient();
  await supabase.rpc("set_job_state", { p_job: jobId, p_action: action });
  revalidatePath("/jobs");
}
