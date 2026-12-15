"use client";

import { useActionState } from "react";
import type { ProviderState } from "./actions";

type Provider = {
  name: string; enabled: boolean; cost_known: boolean; manual_review_approved: boolean;
  unit_cost_usd: string | null; monthly_limit_usd: string | null; notes: string;
};
const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export function ProviderForm({ provider, action }: { provider: Provider; action: (p: ProviderState, f: FormData) => Promise<ProviderState> }) {
  const [state, formAction, pending] = useActionState<ProviderState, FormData>(action, {});
  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
      <p className="font-medium">{provider.name}</p>
      <p className="text-xs text-zinc-500">{provider.notes}</p>
      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={provider.enabled} /> Enabled</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="cost_known" defaultChecked={provider.cost_known} /> Cost known</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="manual_review_approved" defaultChecked={provider.manual_review_approved} /> Unknown cost manually approved</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Cost per operation (USD)<input name="unit_cost_usd" type="number" step="0.0001" min="0" defaultValue={provider.unit_cost_usd ?? ""} className={input} /></label>
        <label className="text-sm">Provider monthly cap (USD, optional)<input name="monthly_limit_usd" type="number" step="0.01" min="0" defaultValue={provider.monthly_limit_usd ?? ""} className={input} /></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" /> I confirm this change.</label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Saving…" : "Save provider"}</button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved</p>}
      </div>
    </form>
  );
}
