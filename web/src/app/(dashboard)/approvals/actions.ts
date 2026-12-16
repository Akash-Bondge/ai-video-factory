"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { APPROVAL_STAGES, DECISIONS } from "@/lib/control";
import { createClient } from "@/lib/supabase/server";

export type ApprovalState = { error?: string; saved?: boolean };

const Input = z
  .object({
    project_id: z.uuid(),
    stage: z.enum(Object.keys(APPROVAL_STAGES) as [keyof typeof APPROVAL_STAGES]),
    decision: z.enum(Object.keys(DECISIONS) as [keyof typeof DECISIONS]),
    comments: z.string().trim().max(5000),
    subject_type: z.enum(["", "scene", "character", "storyboard", "script"]).default(""),
    subject_id: z.union([z.literal(""), z.uuid()]).default(""),
    return_to: z.string().regex(/^\/[A-Za-z0-9/_?=&-]*$/).default("/approvals"),
  })
  .refine((v) => v.decision !== "rejected" || v.comments.length > 0, { message: "Please give a reason for rejecting." })
  .refine((v) => v.decision !== "changes_requested" || v.comments.length > 0, { message: "Please say what should change." });

export async function recordApproval(_prev: ApprovalState, form: FormData): Promise<ApprovalState> {
  const parsed = Input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const { subject_type, subject_id, return_to, ...rest } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("approvals").insert({
    ...rest,
    subject_type: subject_type || null,
    subject_id: subject_id || null,
  });
  if (error?.message?.startsWith("originality_review_required")) {
    return { error: "First record a passed originality review of the current story concept version (Story tab)." };
  }
  // Database rules raise "rule_name: explanation"; show the explanation.
  const rule = error?.message?.match(/^[a-z0-9_]+: (.+)$/);
  if (rule) return { error: rule[1].charAt(0).toUpperCase() + rule[1].slice(1) + "." };
  if (error) return { error: "Could not record the decision." };
  revalidatePath("/approvals");
  revalidatePath(return_to.split("?")[0]);
  return { saved: true };
}
