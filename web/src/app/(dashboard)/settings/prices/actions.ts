"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CAPABILITIES, type Capability } from "@/lib/prices";
import { createClient, getWorkspaceId } from "@/lib/supabase/server";

export type PriceState = { error?: string; saved?: boolean };
const Id = z.uuid();

const Input = z.object({
  provider_label: z.string().trim().min(1, "Name the service.").max(100),
  capability: z.enum(Object.keys(CAPABILITIES) as [Capability]),
  unit_cost_usd: z.union([z.literal(""), z.coerce.number().min(0).max(100000)]).transform((v) => (v === "" ? null : v)),
  source_url: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2000)]).transform((v) => v || null),
  checked_on: z.union([z.literal(""), z.iso.date()]).transform((v) => v || null),
  notes: z.string().trim().max(2000),
}).refine((v) => v.unit_cost_usd === null || (v.source_url && v.checked_on), {
  message: "A price needs the page it came from and the date you checked it.",
});

const done = () => { revalidatePath("/settings/prices"); revalidatePath("/projects", "layout"); };

export async function addPrice(_prev: PriceState, form: FormData): Promise<PriceState> {
  const parsed = Input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return { error: "No workspace found." };
  const supabase = await createClient();
  const { error } = await supabase.from("provider_prices").insert({ ...parsed.data, workspace_id: workspaceId });
  if (error) return { error: error.code === "23505" ? "That service already has a price for this capability." : "Could not save." };
  done();
  return { saved: true };
}

export async function updatePrice(id: string, _prev: PriceState, form: FormData): Promise<PriceState> {
  if (!Id.safeParse(id).success) return { error: "Unknown price." };
  const parsed = Input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields." };
  const supabase = await createClient();
  // The capability is fixed once a price exists.
  const { provider_label, unit_cost_usd, source_url, checked_on, notes } = parsed.data;
  const { error } = await supabase.from("provider_prices").update({ provider_label, unit_cost_usd, source_url, checked_on, notes }).eq("id", id);
  if (error) return { error: "Could not save." };
  done();
  return { saved: true };
}

export async function makeDefault(id: string, capability: Capability) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("provider_prices").update({ is_default: false }).eq("capability", capability).eq("is_default", true);
  await supabase.from("provider_prices").update({ is_default: true }).eq("id", id);
  done();
}

export async function setPriceArchived(id: string, archived: boolean) {
  if (!Id.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("provider_prices").update(archived ? { archived_at: new Date().toISOString(), is_default: false } : { archived_at: null }).eq("id", id);
  done();
}
