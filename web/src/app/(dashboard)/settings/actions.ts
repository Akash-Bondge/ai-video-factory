"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ProviderState = { error?: string; saved?: boolean };

const Input = z.object({
  enabled: z.enum(["on"]).optional(),
  cost_known: z.enum(["on"]).optional(),
  manual_review_approved: z.enum(["on"]).optional(),
  unit_cost_usd: z.union([z.literal(""), z.coerce.number().min(0).max(1000)]),
  monthly_limit_usd: z.union([z.literal(""), z.coerce.number().min(0).max(100000)]),
  confirm: z.literal("on", { error: "Tick the box to confirm the change." }),
});

export async function updateProvider(id: string, _prev: ProviderState, form: FormData): Promise<ProviderState> {
  if (!z.uuid().safeParse(id).success) return { error: "Unknown provider." };
  const parsed = Input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const d = parsed.data;
  if (d.cost_known && d.unit_cost_usd === "") return { error: "Enter the cost per operation, or untick “cost known”." };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("providers")
    .update(
      {
        enabled: Boolean(d.enabled),
        cost_known: Boolean(d.cost_known),
        manual_review_approved: Boolean(d.manual_review_approved),
        unit_cost_usd: d.unit_cost_usd === "" ? null : d.unit_cost_usd,
        monthly_limit_usd: d.monthly_limit_usd === "" ? null : d.monthly_limit_usd,
      },
      { count: "exact" },
    )
    .eq("id", id);
  if (error || !count) return { error: "Could not save." };
  revalidatePath("/settings");
  revalidatePath("/usage");
  return { saved: true };
}
