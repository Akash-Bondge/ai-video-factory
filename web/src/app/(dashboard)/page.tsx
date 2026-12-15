import Link from "next/link";
import { type BudgetStatus, budgetLevel, usd } from "@/lib/control";
import { PROJECT_STATUSES, type ProjectStatus } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

type AuditRow = { id: number; action: string; entity_type: string | null; entity_id: string | null; created_at: string };

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5">
      <p className="text-xs uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
      {note && <p className="mt-1 text-xs text-zinc-400">{note}</p>}
    </div>
  );
}

export default async function OverviewPage() {
  const supabase = await createClient();
  const [{ data: projects }, { data: activity }, { count: pendingScenes }, { data: jobs }, { data: budgetRows }] = await Promise.all([
    supabase.from("projects").select("status"),
    supabase
      .from("audit_logs")
      .select("id, action, entity_type, entity_id, created_at")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase.from("scenes").select("id", { count: "exact", head: true }).is("archived_at", null).neq("approval_status", "approved"),
    supabase.from("jobs").select("status").in("status", ["queued", "running", "failed", "blocked"]),
    supabase.rpc("budget_status"),
  ]);
  const jobCount = (s: string[]) => (jobs ?? []).filter((j) => s.includes(j.status)).length;
  const budget = ((budgetRows ?? []) as BudgetStatus[])[0] ?? null;
  const level = budgetLevel(budget);

  const statuses = (projects ?? []).map((p) => p.status as ProjectStatus);
  const active = statuses.filter((s) => s !== "archived");
  const byStage = active.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s]: (acc[s] ?? 0) + 1 }), {});

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-semibold">Overview</h1>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active projects" value={active.length} />
        <Stat label="Scenes awaiting approval" value={pendingScenes ?? 0} />
        <Stat label="Running / failed jobs" value={`${jobCount(["queued", "running"])} / ${jobCount(["failed", "blocked"])}`} note="queued+running / failed+blocked" />
        <Stat label="Remaining budget" value={usd(budget?.remaining_usd)}
          note={level === "limit" ? "Paid operations blocked" : level === "warning" ? "Approaching the monthly limit" : `of ${usd(budget?.monthly_limit_usd)} this month`} />
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-sm font-semibold">Projects by stage</h2>
          <div className="mt-3 rounded-2xl border border-zinc-200 bg-white p-5 text-sm">
            {active.length === 0 ? (
              <p className="text-zinc-500">
                No active projects. <Link href="/projects/new" className="underline">Create one</Link>.
              </p>
            ) : (
              <ul className="space-y-2">
                {Object.entries(byStage).map(([s, n]) => (
                  <li key={s} className="flex justify-between">
                    <span>{PROJECT_STATUSES[s as ProjectStatus]}</span>
                    <span className="font-medium">{n}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        <section>
          <h2 className="text-sm font-semibold">Recent activity</h2>
          <ol className="mt-3 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white text-sm">
            {((activity ?? []) as AuditRow[]).map((a) => (
              <li key={a.id} className="flex justify-between px-5 py-3">
                <span>
                  {a.entity_type === "project" && a.entity_id ? (
                    <Link href={`/projects/${a.entity_id}`} className="hover:underline">{a.action}</Link>
                  ) : (
                    a.action
                  )}
                </span>
                <span className="text-xs text-zinc-500">{new Date(a.created_at).toLocaleString()}</span>
              </li>
            ))}
            {(activity ?? []).length === 0 && <li className="px-5 py-3 text-zinc-500">No activity yet.</li>}
          </ol>
        </section>
      </div>
      <p className="mt-8 text-xs text-zinc-400">Available storage and storage warnings arrive in checkpoint 1c.</p>
    </div>
  );
}
