import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Row = { id: number; action: string; entity_type: string | null; entity_id: string | null; details: Record<string, unknown>; created_at: string };
const PAGE = 100;

export default async function ActivityPage({ searchParams }: PageProps<"/usage/activity">) {
  const { filter, page } = await searchParams;
  const p = Math.max(0, Number(page ?? 0) || 0);
  const f = typeof filter === "string" && /^[a-z_]{1,30}$/.test(filter) ? filter : "";
  const supabase = await createClient();
  let q = supabase.from("audit_logs").select("id, action, entity_type, entity_id, details, created_at")
    .order("created_at", { ascending: false }).range(p * PAGE, p * PAGE + PAGE - 1);
  if (f) q = q.eq("entity_type", f);
  const { data } = await q;
  const rows = (data ?? []) as Row[];
  const filters = ["", "project", "asset", "character", "scene", "approval", "budget", "provider", "job"];

  return (
    <div className="max-w-5xl">
      <Link href="/usage" className="text-sm text-zinc-500 hover:text-zinc-900">← Usage & Budget</Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold">Activity log</h1>
      <p className="text-sm text-zinc-500">Append-only record of changes, approvals, budget events and file operations. It cannot be edited or deleted.</p>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        {filters.map((x) => (
          <Link key={x || "all"} href={x ? `/usage/activity?filter=${x}` : "/usage/activity"}
            className={`rounded-full border px-3 py-1 ${x === f ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white"}`}>
            {x || "all"}
          </Link>
        ))}
      </div>
      <ol className="mt-4 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white text-sm">
        {rows.map((r) => (
          <li key={r.id} className="px-5 py-3">
            <div className="flex justify-between gap-2">
              <span className="font-medium">{r.action}</span>
              <span className="text-xs text-zinc-500">{new Date(r.created_at).toLocaleString()}</span>
            </div>
            {r.details && Object.keys(r.details).length > 0 && (
              <p className="mt-1 break-all font-mono text-xs text-zinc-500">{JSON.stringify(r.details).slice(0, 300)}</p>
            )}
          </li>
        ))}
        {rows.length === 0 && <li className="px-5 py-3 text-zinc-500">No activity.</li>}
      </ol>
      <div className="mt-3 flex justify-between text-sm">
        {p > 0 ? <Link className="underline" href={`/usage/activity?page=${p - 1}${f ? `&filter=${f}` : ""}`}>← Newer</Link> : <span />}
        {rows.length === PAGE && <Link className="underline" href={`/usage/activity?page=${p + 1}${f ? `&filter=${f}` : ""}`}>Older →</Link>}
      </div>
    </div>
  );
}
