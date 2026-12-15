"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type BudgetState = { error?: string; saved?: boolean };
const money = z.coerce.number().min(0).max(100000);

const Input = z.object({
  monthly_limit_usd: money,
  per_video_limit_usd: z.union([z.literal(""), money]),
  alert_percent: z.coerce.number().int().min(10).max(99),
  confirm: z.literal("on", { error: "Tick the box to confirm the change." }),
});

/** Spending limits change only with explicit confirmation; the database records old and new values. */
export async function updateBudget(_prev: BudgetState, form: FormData): Promise<BudgetState> {
  const parsed = Input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const { monthly_limit_usd, per_video_limit_usd, alert_percent } = parsed.data;
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("budgets")
    .update(
      {
        monthly_limit_usd,
        per_video_limit_usd: per_video_limit_usd === "" ? null : per_video_limit_usd,
        alert_threshold: alert_percent / 100,
      },
      { count: "exact" },
    )
    .not("id", "is", null);
  if (error || !count) return { error: "Could not save the limits." };
  revalidatePath("/usage");
  revalidatePath("/");
  return { saved: true };
}
