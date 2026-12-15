import { AutoRefresh } from "@/components/auto-refresh";
import { BudgetMeter } from "@/components/budget-meter";
import { type BudgetStatus, JOB_STATUS_STYLE, usd } from "@/lib/control";
import { createClient } from "@/lib/supabase/server";
import { jobAction } from "./actions";
import { QueueForm } from "./queue-form";

type Job = {
  id: string;
  label: string;
  kind: string;
  status: string;
  progress: number;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  estimated_cost_usd: string | null;
  cancel_requested: boolean;
  created_at: string;
  finished_at: string | null;
  heartbeat_at: string | null;
  project: { name: string } | null;
};
type Log = { id: number; job_id: string; level: string; message: string; created_at: string };

const ACTIONS: Record<string, ("cancel" | "pause" | "resume" | "retry")[]> = {
  queued: ["pause", "cancel"],
  paused: ["resume", "cancel"],
  running: ["cancel"],
  blocked: ["retry", "cancel"],
  failed: ["retry"],
  cancelled: ["retry"],
  succeeded: [],
};

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const { open } = await searchParams;
  const supabase = await createClient();
  const [{ data: jobs }, { data: projects }, { data: status }] = await Promise.all([
    supabase.from("jobs")
      .select("id, label, kind, status, progress, attempts, max_attempts, last_error, estimated_cost_usd, cancel_requested, created_at, finished_at, heartbeat_at, project:projects(name)")
      .order("created_at", { ascending: false }).limit(50),
    supabase.from("projects").select("id, name").is("archived_at", null).order("name"),
    supabase.rpc("budget_status"),
  ]);
  const list = (jobs ?? []) as unknown as Job[];
  const openId = typeof open === "string" ? open : undefined;
  const { data: logs } = openId
    ? await supabase.from("job_logs").select("*").eq("job_id", openId).order("id")
    : { data: [] as Log[] };
  const active = list.some((j) => j.status === "queued" || j.status === "running");
  const btn = "rounded border border-zinc-300 px-2 py-1 text-xs capitalize hover:bg-zinc-50";

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Jobs</h1>
        <AutoRefresh active={active} />
      </div>
      <p className="mt-1 text-sm text-zinc-500">
        Background tasks run in the worker (<code>pnpm dev:worker</code>), only while this Mac is awake. Budget is checked before every paid step.
      </p>
      <div className="mt-5 space-y-4">
        <BudgetMeter budget={((status ?? []) as BudgetStatus[])[0] ?? null} />
        <QueueForm projects={projects ?? []} />
      </div>
      <ul className="mt-6 space-y-2">
        {list.map((j) => (
          <li key={j.id} className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${JOB_STATUS_STYLE[j.status]}`}>{j.status}{j.cancel_requested && j.status === "running" ? " (cancelling)" : ""}</span>
              <span className="font-medium">{j.label || j.kind}</span>
              <span className="text-xs text-zinc-500">{j.project?.name} · attempt {j.attempts}/{j.max_attempts} · {usd(j.estimated_cost_usd)}</span>
              <div className="ml-auto flex gap-1">
                {ACTIONS[j.status]?.map((a) => (
                  <form key={a} action={jobAction.bind(null, j.id, a)}><button className={btn}>{a}</button></form>
                ))}
                <a href={openId === j.id ? "/jobs" : `/jobs?open=${j.id}`} className={btn}>{openId === j.id ? "hide log" : "log"}</a>
              </div>
            </div>
            {(j.status === "running" || j.progress > 0) && j.status !== "succeeded" && (
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-100"><div className="h-full bg-blue-500" style={{ width: `${j.progress}%` }} /></div>
            )}
            {j.last_error && <p className="mt-2 text-sm text-red-700">{j.last_error}</p>}
            {openId === j.id && (
              <ol className="mt-3 space-y-1 rounded-lg bg-zinc-50 p-3 font-mono text-xs">
                {((logs ?? []) as Log[]).map((l) => (
                  <li key={l.id} className={l.level === "error" ? "text-red-700" : l.level === "warning" ? "text-amber-700" : "text-zinc-700"}>
                    {new Date(l.created_at).toLocaleTimeString()} {l.message}
                  </li>
                ))}
                {(logs ?? []).length === 0 && <li className="text-zinc-500">No log entries.</li>}
              </ol>
            )}
          </li>
        ))}
        {list.length === 0 && <li className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">No jobs yet.</li>}
      </ul>
    </div>
  );
}
