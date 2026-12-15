"use client";

import { useActionState } from "react";
import { type BudgetState, updateBudget } from "./actions";

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export function BudgetForm({ monthly, perVideo, alertPercent }: { monthly: number; perVideo: number | null; alertPercent: number }) {
  const [state, action, pending] = useActionState<BudgetState, FormData>(updateBudget, {});
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
      <p className="text-sm font-semibold">Spending limits</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Monthly limit (USD)<input name="monthly_limit_usd" type="number" step="0.01" min="0" defaultValue={monthly} className={input} /></label>
        <label className="text-sm">Per-video limit (USD, optional)<input name="per_video_limit_usd" type="number" step="0.01" min="0" defaultValue={perVideo ?? ""} className={input} /></label>
        <label className="text-sm">Warn at (% of monthly)<input name="alert_percent" type="number" min="10" max="99" defaultValue={alertPercent} className={input} /></label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="confirm" /> I confirm this change to my spending limits.
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Saving…" : "Save limits"}
        </button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved and recorded in the activity log</p>}
      </div>
      <p className="text-xs text-zinc-500">Project budgets are set on each project. A $0 monthly limit blocks every paid operation.</p>
    </form>
  );
}
