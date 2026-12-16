"use client";

import { useActionState } from "react";
import { CAPABILITIES, type Price } from "@/lib/prices";
import type { PriceState } from "./actions";

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export function PriceForm({ action, price }: { action: (p: PriceState, f: FormData) => Promise<PriceState>; price?: Price }) {
  const [state, formAction, pending] = useActionState<PriceState, FormData>(action, {});
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-6">
      <label className="text-sm sm:col-span-2">Service<input name="provider_label" required maxLength={100} defaultValue={price?.provider_label} placeholder="e.g. Image model X" className={input} /></label>
      <label className="text-sm sm:col-span-2">Capability
        <select name="capability" defaultValue={price?.capability ?? "image"} disabled={Boolean(price)} className={input}>
          {Object.entries(CAPABILITIES).map(([k, c]) => <option key={k} value={k}>{c.label} ({c.unit})</option>)}
        </select>
        {price && <input type="hidden" name="capability" value={price.capability} />}
      </label>
      <label className="text-sm sm:col-span-2">Price in USD <span className="text-zinc-500">(empty = unknown)</span>
        <input name="unit_cost_usd" type="number" step="0.0001" min={0} defaultValue={price?.unit_cost_usd ?? ""} className={input} />
      </label>
      <label className="text-sm sm:col-span-3">Source page<input name="source_url" type="url" defaultValue={price?.source_url ?? ""} placeholder="https://…" className={input} /></label>
      <label className="text-sm sm:col-span-1">Checked on<input name="checked_on" type="date" defaultValue={price?.checked_on ?? ""} className={input} /></label>
      <label className="text-sm sm:col-span-2">Notes<input name="notes" maxLength={2000} defaultValue={price?.notes ?? ""} className={input} /></label>
      <div className="flex items-center gap-3 sm:col-span-6">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Saving…" : price ? "Save" : "Add price"}</button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved</p>}
      </div>
    </form>
  );
}
