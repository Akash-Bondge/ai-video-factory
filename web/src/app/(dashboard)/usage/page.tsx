import Link from "next/link";
import { BudgetMeter } from "@/components/budget-meter";
import { type BudgetStatus, usd } from "@/lib/control";
import { createClient } from "@/lib/supabase/server";
import { BudgetForm } from "./budget-form";

type Usage = {
  id: string;
  operation: string;
  estimated_usd: string | null;
  cost_usd: string;
  created_at: string;
  job_id: string | null;
  project: { name: string } | null;
  provider: { name: string } | null;
};

export default async function UsagePage() {
  const supabase = await createClient();
  const [{ data: status }, { data: usage }, { data: providers }] = await Promise.all([
    supabase.rpc("budget_status"),
    supabase
      .from("usage_records")
      .select("id, operation, estimated_usd, cost_usd, created_at, job_id, project:projects(name), provider:providers(name)")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("providers").select("id, name, monthly_limit_usd, unit_cost_usd, cost_known, enabled"),
  ]);
  const budget = ((status ?? []) as BudgetStatus[])[0] ?? null;
  const rows = (usage ?? []) as unknown as Usage[];

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Usage & Budget</h1>
        <Link href="/usage/activity" className="text-sm underline">Activity log →</Link>
      </div>
      <div className="mt-6 space-y-6">
        <BudgetMeter budget={budget} />
        {budget && (
          <BudgetForm
            monthly={Number(budget.monthly_limit_usd)}
            perVideo={budget.per_video_limit_usd === null ? null : Number(budget.per_video_limit_usd)}
            alertPercent={Math.round(Number(budget.alert_threshold) * 100)}
          />
        )}
        <section>
          <h2 className="text-sm font-semibold">Providers</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {(providers ?? []).map((p) => (
              <li key={p.id} className="flex justify-between rounded-lg border border-zinc-200 bg-white px-4 py-2">
                <span>{p.name}{p.enabled ? "" : " (disabled)"}</span>
                <span className="text-zinc-500">
                  {p.cost_known ? `${usd(p.unit_cost_usd)} per operation` : "cost unknown — needs review"} · monthly cap {usd(p.monthly_limit_usd)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-zinc-500">Change provider settings in <Link href="/settings" className="underline">Settings</Link>.</p>
        </section>
        <section>
          <h2 className="text-sm font-semibold">Usage history</h2>
          <div className="mt-2 overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500">
                <tr><th className="px-4 py-2">When</th><th className="px-4 py-2">Operation</th><th className="px-4 py-2">Project</th><th className="px-4 py-2">Provider</th><th className="px-4 py-2 text-right">Estimated</th><th className="px-4 py-2 text-right">Actual</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2 text-zinc-500">{new Date(u.created_at).toLocaleString()}</td>
                    <td className="px-4 py-2">{u.operation}</td>
                    <td className="px-4 py-2">{u.project?.name ?? "—"}</td>
                    <td className="px-4 py-2">{u.provider?.name ?? "—"}</td>
                    <td className="px-4 py-2 text-right">{usd(u.estimated_usd)}</td>
                    <td className="px-4 py-2 text-right font-medium">{usd(u.cost_usd)}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-zinc-500">No usage yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
